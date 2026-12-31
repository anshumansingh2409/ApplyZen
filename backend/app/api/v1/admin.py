"""
ApplyZen Admin Monitoring & Operations API
Strictly protected by get_current_admin — exposes platform-wide analytics,
user directory (sanitized, zero secrets/tokens), full billing ledger, and support tickets.
"""
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, Depends, Query

from app.auth.dependencies import get_current_admin, is_admin_user
from app.core.exceptions import ApplyZenException, NotFoundError
from app.database.mongodb import get_database
from app.services.payment_service import format_inr, get_gateway_status

admin_router = APIRouter(prefix="/admin", tags=["Admin"])

ALLOWED_TICKET_STATUSES = {"OPEN", "IN_PROGRESS", "RESOLVED"}


def _is_paid_status(status: Optional[str]) -> bool:
    return str(status or "").upper() in {"PAID", "PAID_BY_COUPON"}


def _safe_date_key(doc: Dict[str, Any], field: str = "created_at") -> str:
    return str(doc.get(field) or "")


def _in_current_month(iso_str: Optional[str], now: datetime) -> bool:
    if not iso_str:
        return False
    try:
        raw = str(iso_str).strip()
        if raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        dt = datetime.fromisoformat(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt = dt.astimezone(timezone.utc)
        return dt.year == now.year and dt.month == now.month
    except Exception:
        return False


def _payment_amount_paise(p: Dict[str, Any]) -> int:
    if p.get("amount_paise") is not None:
        return int(p["amount_paise"])
    return int(round(float(p.get("amount") or 0) * 100))


def _payment_discount_paise(p: Dict[str, Any]) -> int:
    if p.get("discount_paise") is not None:
        return int(p["discount_paise"])
    return int(round(float(p.get("discount_inr") or 0) * 100))


def _sanitize_user(
    u: Dict[str, Any],
    inboxes_by_user: Dict[str, List[Dict[str, Any]]],
    spend_by_user: Dict[str, int],
    paid_count_by_user: Dict[str, int],
    opps_by_user: Dict[str, int],
    apps_by_user: Dict[str, int],
) -> Dict[str, Any]:
    uid = str(u.get("_id") or u.get("id") or "")
    spend_paise = spend_by_user.get(uid, 0)
    return {
        "id": uid,
        "full_name": u.get("full_name") or "",
        "email": (u.get("email") or "").strip().lower(),
        "role": u.get("role") or "user",
        "is_admin": is_admin_user(u),
        "is_active": bool(u.get("is_active", True)),
        "email_verified": bool(u.get("email_verified", False)),
        "subscription_plan": u.get("subscription_plan") or "Free",
        "subscription_status": u.get("subscription_status") or ("active" if (u.get("subscription_plan") or "Free").lower() != "free" else "free"),
        "subscription_expires_at": u.get("subscription_expires_at"),
        "connected_inboxes": inboxes_by_user.get(uid, []),
        "total_paid_paise": spend_paise,
        "total_paid_formatted": format_inr(spend_paise),
        "payments_count": paid_count_by_user.get(uid, 0),
        "opportunities_count": opps_by_user.get(uid, 0),
        "applications_count": apps_by_user.get(uid, 0),
        "created_at": u.get("created_at"),
        "updated_at": u.get("updated_at"),
    }


@admin_router.get("/overview")
async def get_admin_overview(admin_user: dict = Depends(get_current_admin)):
    """Comprehensive platform monitoring summary for administrators."""
    db = get_database()
    now = datetime.now(timezone.utc)

    users = await db.users.find(
        {},
        {
            "hashed_password": 0,
            "password_reset_token": 0,
            "email_verification_token": 0,
            "email_verification_otp": 0,
        },
    ).to_list(1000)
    payments = await db.payments.find({}).to_list(1000)
    payment_orders = await db.payment_orders.find({}).to_list(1000)
    coupons = await db.coupons.find({}).to_list(500)
    opportunities = await db.opportunities.find({}, {"user_id": 1}).to_list(5000)
    applications = await db.applications.find({}, {"user_id": 1, "status": 1}).to_list(5000)
    resumes_count = await db.resumes.count_documents({})
    oauth_conns = await db.oauth_connections.find(
        {"is_active": True},
        {"user_id": 1, "provider": 1, "account_email": 1, "is_active": 1},
    ).to_list(2000)
    tickets = await db.support_requests.find({}).to_list(500)

    # Filter to regular client accounts only (admins excluded from Users directory & metrics)
    client_users = [u for u in users if not is_admin_user(u)]

    # Plan distribution
    plan_counts = {"Free": 0, "Pro": 0, "Enterprise": 0}
    new_users_this_month = 0
    user_by_id: Dict[str, Dict[str, Any]] = {}
    for u in users:
        user_by_id[str(u.get("_id") or "")] = u

    for u in client_users:
        p_raw = str(u.get("subscription_plan") or "Free").strip().lower()
        if p_raw == "pro":
            plan_counts["Pro"] += 1
        elif p_raw in ("enterprise", "ultra"):
            plan_counts["Enterprise"] += 1
        else:
            plan_counts["Free"] += 1
        if _in_current_month(u.get("created_at"), now):
            new_users_this_month += 1

    # Revenue & payments summary
    total_revenue_paise = 0
    month_revenue_paise = 0
    total_discount_paise = 0
    paid_count = 0
    coupon_paid_count = 0
    method_breakdown: Dict[str, int] = {}

    for p in payments:
        status = str(p.get("status") or "").upper()
        if _is_paid_status(status) and str(p.get("currency") or "INR").upper() == "INR":
            amt = _payment_amount_paise(p)
            disc = _payment_discount_paise(p)
            total_revenue_paise += amt
            total_discount_paise += disc
            paid_count += 1
            if status == "PAID_BY_COUPON" or amt == 0:
                coupon_paid_count += 1
            if _in_current_month(p.get("created_at"), now):
                month_revenue_paise += amt
            method_key = str(p.get("payment_method") or "other").lower()
            method_breakdown[method_key] = method_breakdown.get(method_key, 0) + 1

    pending_orders_count = sum(1 for o in payment_orders if str(o.get("status") or "").upper() == "CREATED")
    failed_orders_count = sum(1 for o in payment_orders if str(o.get("status") or "").upper() == "FAILED")

    # Connected inboxes
    gmail_connected = sum(1 for c in oauth_conns if str(c.get("provider") or "").lower() == "gmail")
    outlook_connected = sum(1 for c in oauth_conns if str(c.get("provider") or "").lower() == "outlook")

    # Coupons summary
    active_coupons = sum(1 for c in coupons if c.get("is_active"))
    total_redemptions = sum(int(c.get("used_count") or 0) for c in coupons)

    # Support tickets summary
    open_tickets = sum(1 for t in tickets if str(t.get("status") or "OPEN").upper() == "OPEN")
    in_progress_tickets = sum(1 for t in tickets if str(t.get("status") or "").upper() == "IN_PROGRESS")

    # Recent client users & recent payments
    recent_users_raw = sorted(client_users, key=lambda d: _safe_date_key(d, "created_at"), reverse=True)[:6]
    recent_users = [
        {
            "id": str(u.get("_id") or ""),
            "full_name": u.get("full_name") or "",
            "email": (u.get("email") or "").strip().lower(),
            "subscription_plan": u.get("subscription_plan") or "Free",
            "is_admin": is_admin_user(u),
            "created_at": u.get("created_at"),
        }
        for u in recent_users_raw
    ]

    recent_payments_raw = sorted(payments, key=lambda d: _safe_date_key(d, "created_at"), reverse=True)[:6]
    recent_payments = []
    for p in recent_payments_raw:
        uid = str(p.get("user_id") or "")
        u = user_by_id.get(uid) or {}
        amt = _payment_amount_paise(p)
        recent_payments.append({
            "id": str(p.get("_id") or ""),
            "transaction_id": p.get("transaction_id") or p.get("cashfree_order_id") or "",
            "user_id": uid,
            "user_name": u.get("full_name") or "",
            "user_email": (p.get("user_email") or u.get("email") or "").strip().lower(),
            "plan": p.get("plan_display_name") or p.get("plan") or "",
            "payment_method": p.get("payment_method") or "",
            "coupon_code": p.get("coupon_code"),
            "amount_paise": amt,
            "amount_formatted": format_inr(amt),
            "status": p.get("status") or "PAID",
            "created_at": p.get("created_at"),
        })

    return {
        "kpis": {
            "total_users": len(client_users),
            "new_users_this_month": new_users_this_month,
            "paid_subscribers": plan_counts["Pro"] + plan_counts["Enterprise"],
            "total_revenue_paise": total_revenue_paise,
            "total_revenue_formatted": format_inr(total_revenue_paise),
            "month_revenue_paise": month_revenue_paise,
            "month_revenue_formatted": format_inr(month_revenue_paise),
            "total_discount_paise": total_discount_paise,
            "total_discount_formatted": format_inr(total_discount_paise),
            "paid_transactions": paid_count,
            "coupon_activations": coupon_paid_count,
            "pending_orders": pending_orders_count,
            "failed_orders": failed_orders_count,
            "total_opportunities": len(opportunities),
            "total_applications": len(applications),
            "total_resumes": resumes_count,
            "connected_gmail": gmail_connected,
            "connected_outlook": outlook_connected,
            "active_coupons": active_coupons,
            "total_coupons": len(coupons),
            "total_redemptions": total_redemptions,
            "open_tickets": open_tickets,
            "in_progress_tickets": in_progress_tickets,
            "total_tickets": len(tickets),
        },
        "plan_distribution": plan_counts,
        "method_breakdown": method_breakdown,
        "gateway": get_gateway_status(),
        "recent_users": recent_users,
        "recent_payments": recent_payments,
    }


@admin_router.get("/users")
async def list_admin_users(
    search: Optional[str] = Query(None, max_length=120),
    plan: Optional[str] = Query(None, max_length=40),
    admin_user: dict = Depends(get_current_admin),
):
    """Returns sanitized user directory with billing spend, inboxes, and activity counts."""
    db = get_database()
    users = await db.users.find(
        {},
        {
            "hashed_password": 0,
            "password_reset_token": 0,
            "email_verification_token": 0,
            "email_verification_otp": 0,
        },
    ).to_list(1000)
    oauth_conns = await db.oauth_connections.find(
        {"is_active": True},
        {"user_id": 1, "provider": 1, "account_email": 1},
    ).to_list(2000)
    payments = await db.payments.find({}).to_list(2000)
    opps = await db.opportunities.find({}, {"user_id": 1}).to_list(5000)
    apps = await db.applications.find({}, {"user_id": 1}).to_list(5000)

    inboxes_by_user: Dict[str, List[Dict[str, Any]]] = {}
    for c in oauth_conns:
        uid = str(c.get("user_id") or "")
        inboxes_by_user.setdefault(uid, []).append({
            "provider": c.get("provider"),
            "account_email": c.get("account_email"),
        })

    spend_by_user: Dict[str, int] = {}
    paid_count_by_user: Dict[str, int] = {}
    for p in payments:
        if _is_paid_status(p.get("status")) and str(p.get("currency") or "INR").upper() == "INR":
            uid = str(p.get("user_id") or "")
            spend_by_user[uid] = spend_by_user.get(uid, 0) + _payment_amount_paise(p)
            paid_count_by_user[uid] = paid_count_by_user.get(uid, 0) + 1

    opps_by_user: Dict[str, int] = {}
    for o in opps:
        uid = str(o.get("user_id") or "")
        opps_by_user[uid] = opps_by_user.get(uid, 0) + 1

    apps_by_user: Dict[str, int] = {}
    for a in apps:
        uid = str(a.get("user_id") or "")
        apps_by_user[uid] = apps_by_user.get(uid, 0) + 1

    # Strictly exclude admin accounts from the Users directory
    client_users = [u for u in users if not is_admin_user(u)]
    sanitized = [
        _sanitize_user(u, inboxes_by_user, spend_by_user, paid_count_by_user, opps_by_user, apps_by_user)
        for u in client_users
    ]

    if search and search.strip():
        q = search.strip().lower()
        sanitized = [
            u for u in sanitized
            if q in (u["full_name"] or "").lower()
            or q in (u["email"] or "").lower()
            or any(q in (i.get("account_email") or "").lower() for i in u["connected_inboxes"])
        ]

    if plan and plan.strip().lower() not in ("all", ""):
        p_filter = plan.strip().lower()
        sanitized = [u for u in sanitized if (u["subscription_plan"] or "free").lower() == p_filter]

    sanitized.sort(key=lambda d: str(d.get("created_at") or ""), reverse=True)
    return {
        "users": sanitized,
        "total": len(sanitized),
    }


@admin_router.get("/billings")
async def list_admin_billings(
    search: Optional[str] = Query(None, max_length=120),
    status: Optional[str] = Query(None, max_length=40),
    admin_user: dict = Depends(get_current_admin),
):
    """Returns complete billing ledger across ALL users (finalized payments + pending/failed orders)."""
    db = get_database()
    payments = await db.payments.find({}).to_list(1000)
    orders = await db.payment_orders.find({}).to_list(1000)
    users = await db.users.find({}, {"full_name": 1, "email": 1}).to_list(1000)

    user_map = {str(u.get("_id") or ""): u for u in users}
    records: List[Dict[str, Any]] = []
    paid_order_ids = set()

    total_revenue_paise = 0
    total_discount_paise = 0
    paid_count = 0
    pending_count = 0
    failed_count = 0

    for p in payments:
        order_id = str(p.get("order_id") or "")
        if order_id:
            paid_order_ids.add(order_id)
        uid = str(p.get("user_id") or "")
        u = user_map.get(uid) or {}
        amt_paise = _payment_amount_paise(p)
        disc_paise = _payment_discount_paise(p)
        orig_paise = int(p.get("original_amount_paise") or (amt_paise + disc_paise))
        st = str(p.get("status") or "PAID").upper()

        if _is_paid_status(st) and str(p.get("currency") or "INR").upper() == "INR":
            total_revenue_paise += amt_paise
            total_discount_paise += disc_paise
            paid_count += 1

        records.append({
            "id": str(p.get("_id") or ""),
            "record_type": "payment",
            "transaction_id": p.get("transaction_id") or p.get("cashfree_order_id") or "",
            "order_id": p.get("cashfree_order_id") or order_id,
            "user_id": uid,
            "user_name": u.get("full_name") or "",
            "user_email": (p.get("user_email") or u.get("email") or "").strip().lower(),
            "plan": p.get("plan_display_name") or p.get("plan") or "",
            "payment_method": p.get("payment_method") or "cashfree",
            "upi_app": p.get("upi_app"),
            "upi_id": p.get("upi_id"),
            "card_last4": p.get("card_last4"),
            "coupon_code": p.get("coupon_code"),
            "currency": p.get("currency") or "INR",
            "original_amount_paise": orig_paise,
            "original_amount_formatted": format_inr(orig_paise),
            "discount_paise": disc_paise,
            "discount_formatted": format_inr(disc_paise),
            "amount_paise": amt_paise,
            "amount_formatted": format_inr(amt_paise) if str(p.get("currency") or "INR").upper() == "INR" else f"${p.get('amount')}",
            "status": st,
            "subscription_expires_at": p.get("subscription_expires_at"),
            "created_at": p.get("created_at"),
        })

    # Include non-finalized orders (pending / failed) so admins can monitor everything
    for o in orders:
        oid = str(o.get("_id") or "")
        st = str(o.get("status") or "CREATED").upper()
        if oid in paid_order_ids or st == "PAID":
            continue
        if st == "FAILED":
            failed_count += 1
        else:
            pending_count += 1

        uid = str(o.get("user_id") or "")
        u = user_map.get(uid) or {}
        amt_paise = int(o.get("final_amount_paise") or 0)
        disc_paise = int(o.get("discount_paise") or 0)
        orig_paise = int(o.get("original_amount_paise") or (amt_paise + disc_paise))

        records.append({
            "id": f"ord_{oid}",
            "record_type": "order",
            "transaction_id": o.get("cashfree_order_id") or oid,
            "order_id": o.get("cashfree_order_id") or oid,
            "user_id": uid,
            "user_name": u.get("full_name") or "",
            "user_email": (o.get("user_email") or u.get("email") or "").strip().lower(),
            "plan": o.get("plan_display_name") or o.get("plan_name") or "",
            "payment_method": o.get("preferred_method") or "cashfree",
            "upi_app": o.get("upi_app"),
            "upi_id": o.get("upi_id"),
            "card_last4": None,
            "coupon_code": o.get("coupon_code"),
            "currency": o.get("currency") or "INR",
            "original_amount_paise": orig_paise,
            "original_amount_formatted": format_inr(orig_paise),
            "discount_paise": disc_paise,
            "discount_formatted": format_inr(disc_paise),
            "amount_paise": amt_paise,
            "amount_formatted": format_inr(amt_paise),
            "status": st,
            "failure_reason": o.get("failure_reason"),
            "subscription_expires_at": None,
            "created_at": o.get("created_at"),
        })

    if search and search.strip():
        q = search.strip().lower()
        records = [
            r for r in records
            if q in (r.get("user_email") or "").lower()
            or q in (r.get("user_name") or "").lower()
            or q in (r.get("transaction_id") or "").lower()
            or q in (r.get("order_id") or "").lower()
            or q in (r.get("coupon_code") or "").lower()
            or q in (r.get("plan") or "").lower()
        ]

    if status and status.strip().upper() not in ("ALL", ""):
        st_filter = status.strip().upper()
        if st_filter == "PAID_ALL":
            records = [r for r in records if _is_paid_status(r.get("status"))]
        else:
            records = [r for r in records if str(r.get("status") or "").upper() == st_filter]

    records.sort(key=lambda d: str(d.get("created_at") or ""), reverse=True)
    return {
        "billings": records,
        "summary": {
            "total_records": len(records),
            "paid_count": paid_count,
            "pending_count": pending_count,
            "failed_count": failed_count,
            "total_revenue_paise": total_revenue_paise,
            "total_revenue_formatted": format_inr(total_revenue_paise),
            "total_discount_paise": total_discount_paise,
            "total_discount_formatted": format_inr(total_discount_paise),
        },
    }


@admin_router.get("/tickets")
async def list_admin_tickets(admin_user: dict = Depends(get_current_admin)):
    """Returns all support tickets across all users."""
    db = get_database()
    tickets = await db.support_requests.find({}).to_list(500)
    users = await db.users.find({}, {"full_name": 1, "email": 1}).to_list(1000)
    user_map = {str(u.get("_id") or ""): u for u in users}

    result = []
    for t in tickets:
        uid = str(t.get("user_id") or "")
        u = user_map.get(uid) or {}
        result.append({
            "id": str(t.get("_id") or ""),
            "user_id": uid,
            "user_name": u.get("full_name") or "",
            "user_email": (u.get("email") or "").strip().lower(),
            "category": t.get("category") or "General",
            "subject": t.get("subject") or "",
            "message": t.get("message") or "",
            "status": str(t.get("status") or "OPEN").upper(),
            "created_at": t.get("created_at"),
            "updated_at": t.get("updated_at"),
        })

    result.sort(key=lambda d: str(d.get("created_at") or ""), reverse=True)
    return {"tickets": result, "total": len(result)}


@admin_router.patch("/tickets/{ticket_id}")
async def update_admin_ticket_status(
    ticket_id: str,
    status: str = Body(..., embed=True),
    admin_user: dict = Depends(get_current_admin),
):
    clean_status = str(status or "").strip().upper()
    if clean_status not in ALLOWED_TICKET_STATUSES:
        raise ApplyZenException(
            status_code=400,
            message=f"Status must be one of: {', '.join(sorted(ALLOWED_TICKET_STATUSES))}",
            error_code="INVALID_TICKET_STATUS",
        )

    db = get_database()
    existing = await db.support_requests.find_one({"_id": ticket_id})
    if not existing:
        raise NotFoundError("Support ticket not found.")

    now_iso = datetime.now(timezone.utc).isoformat()
    await db.support_requests.update_one(
        {"_id": ticket_id},
        {"$set": {"status": clean_status, "updated_at": now_iso}},
    )
    return {"success": True, "id": ticket_id, "status": clean_status, "updated_at": now_iso}
