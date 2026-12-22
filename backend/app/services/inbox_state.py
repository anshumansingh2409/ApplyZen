"""
ApplyZen Shared Inbox Connection State Helpers
Provides consistent health checks and active connected account resolution
across API routes, repositories, and background sync workers.
"""
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone, timedelta
import re

from app.database.mongodb import get_database
from app.cache.redis import redis_manager


def normalize_account_email(email: Optional[str]) -> Optional[str]:
    if not email:
        return None
    cleaned = str(email).strip().lower()
    return cleaned if cleaned else None


def build_account_regex_filter(accounts: List[str]) -> Dict[str, Any]:
    normalized = [normalize_account_email(a) for a in accounts if normalize_account_email(a)]
    if len(normalized) == 1:
        return {"$regex": f"^{re.escape(normalized[0])}$", "$options": "i"}
    return {"$in": [re.compile(f"^{re.escape(a)}$", re.IGNORECASE) for a in normalized]}


def get_last_month_cutoff(days: int = 30) -> datetime:
    """Returns rolling UTC cutoff datetime for the last `days` (default 30 days / ~1 month)."""
    return datetime.now(timezone.utc) - timedelta(days=days)


def eval_conn_health(conn: Optional[dict]) -> Dict[str, Any]:
    if not conn:
        return {
            "connected": False,
            "needs_reconnect": False,
            "auth_error": None,
            "account_email": None,
            "account_name": None,
            "last_synced": None,
            "connected_at": None,
            "auth_type": None
        }

    needs_reconnect = bool(conn.get("needs_reconnect"))
    auth_error = conn.get("auth_error")

    # Check if OAuth access token expired and there is no refresh_token to renew it
    if not needs_reconnect and conn.get("auth_type") == "oauth" and not conn.get("refresh_token"):
        exp_str = conn.get("token_expires_at")
        if exp_str:
            try:
                exp_dt = datetime.fromisoformat(str(exp_str).replace("Z", "+00:00"))
                if exp_dt.tzinfo is None:
                    exp_dt = exp_dt.replace(tzinfo=timezone.utc)
                if datetime.now(timezone.utc) >= exp_dt:
                    needs_reconnect = True
                    auth_error = auth_error or "OAuth session expired. Please reconnect to resume automatic email sync."
            except Exception:
                pass

    return {
        "connected": not needs_reconnect,
        "needs_reconnect": needs_reconnect,
        "auth_error": auth_error,
        "account_email": normalize_account_email(conn.get("account_email")),
        "account_name": conn.get("account_name"),
        "last_synced": conn.get("last_synced"),
        "connected_at": conn.get("connected_at"),
        "auth_type": conn.get("auth_type")
    }


async def get_active_connected_accounts(user_id: str, provider: Optional[str] = None) -> List[str]:
    """
    Returns lowercased email addresses for all currently connected and healthy
    email accounts (Gmail / Outlook) belonging to `user_id`.
    """
    db = get_database()
    query: Dict[str, Any] = {
        "user_id": user_id,
        "is_active": True
    }
    if provider:
        query["provider"] = provider.lower()
    else:
        query["provider"] = {"$in": ["gmail", "outlook"]}

    conns = await db.oauth_connections.find(query).to_list(10)
    accounts: List[str] = []
    for c in conns:
        has_creds = bool(c.get("access_token") or c.get("app_password"))
        if not has_creds:
            continue
        health = eval_conn_health(c)
        if health["connected"] and health["account_email"]:
            email_val = health["account_email"]
            if email_val not in accounts:
                accounts.append(email_val)
    return accounts


async def invalidate_user_opportunity_cache(user_id: str, accounts: Optional[List[str]] = None):
    """Clears legacy and account-scoped opportunity caches for a user."""
    await redis_manager.delete(f"cache:opps:{user_id}")
    if accounts:
        for acc in accounts:
            norm = normalize_account_email(acc)
            if norm:
                await redis_manager.delete(f"cache:opps:{user_id}:{norm}")
        joined = ",".join(sorted({normalize_account_email(a) for a in accounts if normalize_account_email(a)}))
        if joined:
            await redis_manager.delete(f"cache:opps:{user_id}:{joined}")


async def backfill_application_accounts_from_opportunities(user_id: str, account_email: str):
    """
    Safely backfills `connected_account` on legacy applications whose linked
    opportunity already belongs to `account_email`. Never touches unrelated docs.
    """
    norm_email = normalize_account_email(account_email)
    if not norm_email:
        return 0
    db = get_database()
    opps = await db.opportunities.find(
        {
            "user_id": user_id,
            "connected_account": {"$regex": f"^{re.escape(norm_email)}$", "$options": "i"}
        },
        {"_id": 1, "provider": 1}
    ).to_list(1000)

    if not opps:
        return 0

    opp_ids = [o["_id"] for o in opps if o.get("_id")]
    if not opp_ids:
        return 0

    res = await db.applications.update_many(
        {
            "user_id": user_id,
            "opportunity_id": {"$in": opp_ids},
            "$or": [
                {"connected_account": {"$exists": False}},
                {"connected_account": None},
                {"connected_account": ""}
            ]
        },
        {"$set": {"connected_account": norm_email, "provider": "gmail"}}
    )
    return getattr(res, "modified_count", 0)


def _parse_utc_iso(val: Optional[str]) -> Optional[datetime]:
    if not val:
        return None
    try:
        dt = datetime.fromisoformat(str(val).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


async def prepare_mailbox_connect_catchup(
    user_id: str,
    account_email: str,
    provider: str = "gmail",
    default_days: int = 30
) -> Optional[str]:
    """
    Called when connecting/reconnecting a mailbox.
    If this specific account was previously connected/disconnected, preserves a
    `catchup_since` checkpoint starting from min(disconnected_at, last_synced_at)
    so every email arriving after disconnect is guaranteed to be ingested.
    """
    norm_email = normalize_account_email(account_email)
    if not norm_email:
        return None
    db = get_database()
    now_iso = datetime.now(timezone.utc).isoformat()
    state = await db.mailbox_sync_state.find_one({
        "user_id": user_id,
        "provider": provider.lower(),
        "account_email": norm_email
    })

    candidates: List[datetime] = []
    if state:
        for k in ("catchup_since", "disconnected_at", "last_synced_at"):
            dt = _parse_utc_iso(state.get(k))
            if dt:
                candidates.append(dt)

    # Also inspect latest already-ingested opportunity for this account if no checkpoint exists yet
    if not candidates:
        latest_opps = await db.opportunities.find(
            {
                "user_id": user_id,
                "connected_account": {"$regex": f"^{re.escape(norm_email)}$", "$options": "i"}
            },
            {"email_received_at": 1}
        ).to_list(500)
        opp_dts = [d for d in (_parse_utc_iso(o.get("email_received_at")) for o in latest_opps) if d]
        if opp_dts:
            candidates.append(max(opp_dts))

    catchup_iso: Optional[str] = None
    if candidates:
        catchup_dt = min(candidates)
        catchup_iso = catchup_dt.isoformat()

    await db.mailbox_sync_state.update_one(
        {
            "user_id": user_id,
            "provider": provider.lower(),
            "account_email": norm_email
        },
        {
            "$set": {
                "user_id": user_id,
                "provider": provider.lower(),
                "account_email": norm_email,
                "catchup_since": catchup_iso,
                "reconnected_at": now_iso,
                "updated_at": now_iso
            },
            "$unset": {"disconnected_at": ""},
            "$setOnInsert": {"created_at": now_iso}
        },
        upsert=True
    )
    return catchup_iso


async def get_mailbox_sync_cutoff(
    user_id: str,
    account_email: str,
    provider: str = "gmail",
    default_days: int = 30
) -> datetime:
    """
    Returns the UTC cutoff datetime for syncing `account_email`:
    - If reconnecting after a disconnect: catches up from the earlier of
      `catchup_since` / `disconnected_at` / `last_synced_at` (even if > 30 days ago).
    - If brand new mailbox: defaults to rolling last `default_days` (30 days / 1 month).
    """
    default_cutoff = get_last_month_cutoff(default_days)
    norm_email = normalize_account_email(account_email)
    if not norm_email:
        return default_cutoff

    db = get_database()
    state = await db.mailbox_sync_state.find_one({
        "user_id": user_id,
        "provider": provider.lower(),
        "account_email": norm_email
    })
    if not state:
        return default_cutoff

    for k in ("catchup_since", "disconnected_at"):
        dt = _parse_utc_iso(state.get(k))
        if dt:
            # 1-hour safety buffer to guarantee zero boundary misses
            buffered = dt - timedelta(hours=1)
            return buffered if buffered < default_cutoff else default_cutoff

    return default_cutoff


async def record_mailbox_synced(
    user_id: str,
    account_email: str,
    provider: str = "gmail",
    synced_at_iso: Optional[str] = None
):
    """Updates per-account `last_synced_at` and clears any pending `catchup_since`."""
    norm_email = normalize_account_email(account_email)
    if not norm_email:
        return
    db = get_database()
    ts = synced_at_iso or datetime.now(timezone.utc).isoformat()
    await db.mailbox_sync_state.update_one(
        {
            "user_id": user_id,
            "provider": provider.lower(),
            "account_email": norm_email
        },
        {
            "$set": {
                "user_id": user_id,
                "provider": provider.lower(),
                "account_email": norm_email,
                "last_synced_at": ts,
                "updated_at": ts
            },
            "$unset": {"catchup_since": "", "disconnected_at": ""},
            "$setOnInsert": {"created_at": ts}
        },
        upsert=True
    )


async def record_mailbox_disconnected(
    user_id: str,
    account_email: str,
    provider: str = "gmail",
    disconnected_at_iso: Optional[str] = None
):
    """Persists `disconnected_at` per account so future reconnects resume right from here."""
    norm_email = normalize_account_email(account_email)
    if not norm_email:
        return
    db = get_database()
    ts = disconnected_at_iso or datetime.now(timezone.utc).isoformat()
    await db.mailbox_sync_state.update_one(
        {
            "user_id": user_id,
            "provider": provider.lower(),
            "account_email": norm_email
        },
        {
            "$set": {
                "user_id": user_id,
                "provider": provider.lower(),
                "account_email": norm_email,
                "disconnected_at": ts,
                "updated_at": ts
            },
            "$setOnInsert": {"created_at": ts, "last_synced_at": ts}
        },
        upsert=True
    )
