"""
ApplyZen Shared Inbox Connection State Helpers
Provides consistent health checks and active connected account resolution
across API routes, repositories, and background sync workers.
"""
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone, timedelta
import re

from app.database.mongodb import get_database, db_manager
from app.cache.redis import redis_manager

_ENSURED_COMPASS_VIEWS: set = set()


def compass_opportunities_view_name(account_email: str) -> str:
    """Generates a valid, readable MongoDB Compass view name scoped to one email."""
    slug = re.sub(r"[^a-z0-9]+", "_", normalize_account_email(account_email) or "unknown").strip("_")
    # MongoDB collection names must stay concise (well under 120 bytes)
    return f"opportunities_{slug[:80]}"


async def _ensure_compass_view(
    db,
    view_name: str,
    view_on: str,
    pipeline: List[Dict[str, Any]],
) -> bool:
    """Safely creates or updates a read-only MongoDB View (never drops/modifies real collections)."""
    try:
        existing_names = await db.list_collection_names()
        if view_name not in existing_names:
            await db.create_collection(view_name, viewOn=view_on, pipeline=pipeline)
        else:
            await db.command({
                "collMod": view_name,
                "viewOn": view_on,
                "pipeline": pipeline,
            })
        return True
    except Exception as exc:
        from app.core.logging import logger
        logger.debug(f"Could not ensure Compass view '{view_name}': {exc}")
        return False


_SENSITIVE_USER_FIELDS_PROJECT = {
    "hashed_password": 0,
    "verification_token": 0,
    "verification_otp": 0,
    "verification_expires_at": 0,
    "reset_token": 0,
    "reset_otp": 0,
    "reset_expires_at": 0,
    "password_reset_token": 0,
    "email_verification_token": 0,
    "email_verification_otp": 0,
}

_ENSURED_ADMIN_VIEWS: bool = False
_ENSURED_CLIENT_VIEWS: set = set()


async def ensure_compass_admin_views() -> List[str]:
    """
    Creates grouped `admin_*` read-only MongoDB Compass views so all admin data
    sits together alphabetically at the top of Compass with zero duplication.
    Never exposes plaintext passwords, password hashes, OTPs, or reset tokens.
    """
    global _ENSURED_ADMIN_VIEWS
    if _ENSURED_ADMIN_VIEWS:
        return []
    if getattr(db_manager, "is_in_memory", False):
        return []

    db = get_database()
    if not hasattr(db, "create_collection") or not hasattr(db, "list_collection_names"):
        return []

    defs = [
        ("admin_users", "users", [{"$project": _SENSITIVE_USER_FIELDS_PROJECT}]),
        ("admin_billings", "payments", [{"$sort": {"created_at": -1}}]),
        ("admin_payment_orders", "payment_orders", [{"$sort": {"created_at": -1}}]),
        ("admin_coupons", "coupons", [{"$sort": {"created_at": -1}}]),
        ("admin_coupon_redemptions", "coupon_redemptions", [{"$sort": {"redeemed_at": -1}}]),
        ("admin_support_tickets", "support_requests", [{"$sort": {"created_at": -1}}]),
    ]
    ensured: List[str] = []
    for view_name, view_on, pipeline in defs:
        if await _ensure_compass_view(db, view_name, view_on, pipeline):
            ensured.append(view_name)
    _ENSURED_ADMIN_VIEWS = True
    return ensured


async def ensure_compass_client_views(
    user_id: str,
    account_email: Optional[str],
    user_doc: Optional[Dict[str, Any]] = None,
) -> List[str]:
    """
    Creates ONLY ONE read-only MongoDB Compass view per regular CLIENT right under `opportunities`:
      - opportunities_<email_slug>
    Admin accounts are strictly EXCLUDED from client Compass views (and any stale
    `opportunities_<admin_email>` view is safely dropped if it exists as a view).
    """
    norm_email = normalize_account_email(account_email)
    if not user_id or not norm_email:
        return []

    from app.auth.dependencies import is_admin_user
    if is_admin_user(user_doc or {"email": norm_email}):
        await drop_compass_email_view(str(user_id), norm_email)
        return []

    cache_key = (str(user_id), norm_email)
    if cache_key in _ENSURED_CLIENT_VIEWS:
        return []
    if getattr(db_manager, "is_in_memory", False):
        return []

    db = get_database()
    if not hasattr(db, "create_collection") or not hasattr(db, "list_collection_names"):
        return []

    view_name = compass_opportunities_view_name(norm_email)
    uid = str(user_id)
    pipeline = [{"$match": {"user_id": uid}}]
    ensured: List[str] = []
    if await _ensure_compass_view(db, view_name, "opportunities", pipeline):
        ensured.append(view_name)
    _ENSURED_CLIENT_VIEWS.add(cache_key)
    return ensured


async def cleanup_legacy_client_views() -> List[str]:
    """
    Safely drops old redundant `client_*` MongoDB VIEWS (strictly verifies type == 'view',
    so real collections can never be dropped).
    """
    if getattr(db_manager, "is_in_memory", False):
        return []
    db = get_database()
    if not hasattr(db, "list_collections") or not hasattr(db, "drop_collection"):
        return []

    dropped: List[str] = []
    try:
        cursor = await db.list_collections(filter={"type": "view"})
        views = await cursor.to_list(length=1000)
        for v in views:
            name = str(v.get("name") or "")
            if name.startswith("client_"):
                await db.drop_collection(name)
                dropped.append(name)
    except Exception as exc:
        from app.core.logging import logger
        logger.debug(f"Could not clean up legacy client_* views: {exc}")
    return dropped


async def ensure_all_compass_views() -> None:
    """
    Called once on startup:
      1. Drops old redundant `client_*` views (strictly views only).
      2. Ensures grouped `admin_*` row-wise views.
      3. Backfills `opportunities_<email>` views for every existing user.
    """
    if getattr(db_manager, "is_in_memory", False):
        return
    try:
        from app.auth.dependencies import is_admin_user
        await cleanup_legacy_client_views()
        await ensure_compass_admin_views()
        db = get_database()
        users = await db.users.find({}, {"_id": 1, "email": 1, "role": 1}).to_list(1000)
        for u in users:
            uid = u.get("_id")
            email = u.get("email")
            if uid and email:
                if is_admin_user(u):
                    await drop_compass_email_view(str(uid), email)
                else:
                    await ensure_compass_client_views(str(uid), email, user_doc=u)
    except Exception as exc:
        from app.core.logging import logger
        logger.debug(f"Could not backfill Compass views on startup: {exc}")


async def ensure_compass_email_view(user_id: str, account_email: Optional[str]) -> Optional[str]:
    """
    Creates (or refreshes if needed) a read-only MongoDB view per email account so that
    MongoDB Compass shows ONLY that email's detected opportunities in its own clickable view.
    Non-destructive: never modifies or deletes documents from `opportunities`.
    No-op when running against the in-memory test database.
    """
    norm_email = normalize_account_email(account_email)
    if not user_id or not norm_email:
        return None

    from app.auth.dependencies import is_admin_user
    if is_admin_user({"email": norm_email}):
        await drop_compass_email_view(str(user_id), norm_email)
        return None

    cache_key = (user_id, norm_email)
    if cache_key in _ENSURED_COMPASS_VIEWS:
        return compass_opportunities_view_name(norm_email)

    if getattr(db_manager, "is_in_memory", False):
        return None

    db = get_database()
    if not hasattr(db, "create_collection") or not hasattr(db, "list_collection_names"):
        return None

    view_name = compass_opportunities_view_name(norm_email)
    pipeline = [
        {
            "$match": {
                "user_id": user_id,
                "connected_account": {
                    "$regex": f"^{re.escape(norm_email)}$",
                    "$options": "i"
                }
            }
        }
    ]
    ok = await _ensure_compass_view(db, view_name, "opportunities", pipeline)
    if ok:
        _ENSURED_COMPASS_VIEWS.add(cache_key)
        return view_name
    return None


async def drop_compass_email_view(user_id: str, account_email: Optional[str]) -> bool:
    """Drops the per-email Compass view when an account is permanently deleted."""
    norm_email = normalize_account_email(account_email)
    if not norm_email:
        return False
    _ENSURED_COMPASS_VIEWS.discard((user_id, norm_email))
    if getattr(db_manager, "is_in_memory", False):
        return False
    db = get_database()
    if not hasattr(db, "drop_collection"):
        return False
    view_name = compass_opportunities_view_name(norm_email)
    try:
        # Verify target is actually a view before dropping (never drop a real collection)
        if hasattr(db, "list_collections"):
            cursor = await db.list_collections(filter={"type": "view", "name": view_name})
            found = await cursor.to_list(length=5)
            if not found:
                return False
        await db.drop_collection(view_name)
        return True
    except Exception:
        return False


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
