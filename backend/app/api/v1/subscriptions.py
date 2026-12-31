"""
ApplyZen Subscriptions, Real Cashfree INR Payments, Admin Coupons & Support Endpoints
"""
import json
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Body, Depends, Header, Request

from app.auth.dependencies import get_current_admin, get_current_user
from app.core.config import settings
from app.core.exceptions import (
    ApplyZenException,
    DuplicateError,
    NotFoundError,
    PermissionDeniedError,
)
from app.core.logging import logger
from app.database.mongodb import get_database
from app.schemas.subscription import (
    AdminCreateCouponRequest,
    AdminUpdateCouponRequest,
    CreateOrderRequest,
    ValidateCouponRequest,
    VerifyPaymentRequest,
)
from app.services.payment_service import (
    PLAN_BY_ID,
    PLAN_CATALOG,
    SUPPORTED_PAYMENT_METHODS,
    SUPPORTED_UPI_APPS,
    UPI_ID_PATTERN,
    create_cashfree_order,
    evaluate_coupon_for_plan,
    fetch_cashfree_order,
    fetch_cashfree_order_payments,
    finalize_paid_order,
    format_inr,
    generate_coupon_code,
    get_gateway_status,
    get_plan_or_raise,
    normalize_coupon_code,
    require_cashfree_credentials,
    sanitize_indian_phone,
    verify_cashfree_webhook_signature,
)

sub_router = APIRouter(prefix="/subscriptions", tags=["Subscriptions"])
support_router = APIRouter(prefix="/support", tags=["Support"])


# --- Public / Authenticated Plans & Gateway Metadata ---
@sub_router.get("/plans")
async def get_plans():
    return PLAN_CATALOG


@sub_router.get("/config")
async def get_payment_config():
    """Returns non-secret gateway status, INR currency, and supported Indian payment methods."""
    return {
        "currency": "INR",
        "symbol": "₹",
        "gateway": get_gateway_status(),
        "payment_methods": SUPPORTED_PAYMENT_METHODS,
        "upi_apps": SUPPORTED_UPI_APPS,
    }


# --- Coupon Validation (User) ---
@sub_router.post("/coupons/validate")
async def validate_coupon(
    payload: ValidateCouponRequest,
    current_user: dict = Depends(get_current_user),
):
    plan = get_plan_or_raise(payload.plan_id, require_paid=True)
    return await evaluate_coupon_for_plan(payload.code, plan, current_user["_id"])


# --- Real Order Creation (Cashfree INR or Validated 100%-Off Admin Coupon) ---
@sub_router.post("/orders")
async def create_payment_order(
    payload: CreateOrderRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    plan = get_plan_or_raise(payload.plan_id, require_paid=True)
    user_id = current_user["_id"]
    user_email = (current_user.get("email") or "").strip().lower()
    user_name = current_user.get("full_name", "Applicant")
    user_phone = sanitize_indian_phone(payload.customer_phone or current_user.get("phone"))

    clean_upi_id: Optional[str] = None
    if payload.upi_id and payload.upi_id.strip():
        clean_upi_id = payload.upi_id.strip()
        if not UPI_ID_PATTERN.match(clean_upi_id):
            raise ApplyZenException(
                status_code=400,
                message="Please enter a valid UPI ID (e.g., name@okhdfcbank or mobile@ybl).",
                error_code="INVALID_UPI_ID",
            )

    original_paise = int(plan["amount_paise"])
    discount_paise = 0
    applied_coupon: Optional[str] = None

    if payload.coupon_code and payload.coupon_code.strip():
        eval_res = await evaluate_coupon_for_plan(payload.coupon_code, plan, user_id)
        discount_paise = int(eval_res["discount_paise"])
        applied_coupon = eval_res["code"]

    final_paise = max(0, original_paise - discount_paise)
    now_iso = datetime.now(timezone.utc).isoformat()
    order_id = str(uuid.uuid4())
    cf_order_id = f"az_{uuid.uuid4().hex[:16]}"
    db = get_database()

    # Case 1: 100%-off admin-generated coupon (strictly verified on server)
    if final_paise == 0 and applied_coupon:
        order_doc = {
            "_id": order_id,
            "provider": "cashfree",
            "cashfree_order_id": None,
            "user_id": user_id,
            "user_email": user_email,
            "plan_id": plan["id"],
            "plan_name": plan["plan_name"],
            "plan_display_name": plan["name"],
            "currency": "INR",
            "original_amount_paise": original_paise,
            "discount_paise": discount_paise,
            "final_amount_paise": 0,
            "coupon_code": applied_coupon,
            "preferred_method": "coupon",
            "upi_app": None,
            "upi_id": None,
            "status": "CREATED",
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        await db.payment_orders.insert_one(order_doc)
        receipt = await finalize_paid_order(
            order_doc=order_doc,
            payment_details={"cf_payment_id": f"COUPON-{uuid.uuid4().hex[:10].upper()}", "payment_group": "coupon"},
            source="free_coupon",
        )
        return {
            "success": True,
            "activated_by_coupon": True,
            "message": f"Coupon '{applied_coupon}' applied! {plan['name']} activated at ₹0.",
            "receipt": receipt,
            "plan": plan["plan_name"],
            "subscription_plan": plan["plan_name"],
        }

    # Case 2: Paid order -> ALWAYS require real Cashfree gateway (zero dummy fallback!)
    require_cashfree_credentials()
    origin_header = request.headers.get("origin") or settings.FRONTEND_URL or "http://localhost:5173"
    return_url = f"{origin_header.rstrip('/')}/pricing?order_id={{order_id}}"

    cf_order = await create_cashfree_order(
        order_id=cf_order_id,
        amount_paise=final_paise,
        customer_id=user_id,
        customer_name=user_name,
        customer_email=user_email,
        customer_phone=user_phone,
        return_url=return_url,
        order_note=f"ApplyZen {plan['name']} (30 days)",
        payment_method=payload.payment_method or "upi_qr",
        tags={
            "applyzen_order_id": order_id,
            "user_id": user_id,
            "plan_id": plan["id"],
            "coupon_code": applied_coupon or "",
        },
    )

    payment_session_id = cf_order.get("payment_session_id")
    if not payment_session_id:
        raise ApplyZenException(
            status_code=502,
            message="Cashfree did not return a payment session ID. Please try again.",
            error_code="MISSING_PAYMENT_SESSION",
        )

    order_doc = {
        "_id": order_id,
        "provider": "cashfree",
        "cashfree_order_id": cf_order.get("order_id") or cf_order_id,
        "cf_internal_id": str(cf_order.get("cf_order_id") or ""),
        "payment_session_id": payment_session_id,
        "user_id": user_id,
        "user_email": user_email,
        "plan_id": plan["id"],
        "plan_name": plan["plan_name"],
        "plan_display_name": plan["name"],
        "currency": "INR",
        "original_amount_paise": original_paise,
        "discount_paise": discount_paise,
        "final_amount_paise": final_paise,
        "coupon_code": applied_coupon,
        "preferred_method": payload.payment_method or "upi_qr",
        "upi_app": payload.upi_app if payload.payment_method == "upi" else ("qr" if payload.payment_method == "upi_qr" else None),
        "upi_id": clean_upi_id if payload.payment_method == "upi" else None,
        "status": "CREATED",
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    await db.payment_orders.insert_one(order_doc)

    return {
        "success": True,
        "activated_by_coupon": False,
        "provider": "cashfree",
        "gateway_mode": get_gateway_status()["mode"],  # "sandbox" or "production"
        "order_id": order_doc["cashfree_order_id"],
        "internal_order_id": order_id,
        "payment_session_id": payment_session_id,
        "amount_paise": final_paise,
        "original_amount_paise": original_paise,
        "discount_paise": discount_paise,
        "amount_formatted": format_inr(final_paise),
        "discount_formatted": format_inr(discount_paise),
        "currency": "INR",
        "plan_id": plan["id"],
        "plan_name": plan["plan_name"],
        "plan_display_name": plan["name"],
        "coupon_code": applied_coupon,
        "preferred_method": payload.payment_method or "upi_qr",
    }


# --- Strict Server-Side Payment Verification (Cashfree API Double-Check) ---
@sub_router.post("/verify")
async def verify_payment(
    payload: VerifyPaymentRequest,
    current_user: dict = Depends(get_current_user),
):
    """Verifies order status, currency, and exact INR amount directly with Cashfree PG API."""
    db = get_database()
    order_doc = await db.payment_orders.find_one({"cashfree_order_id": payload.order_id})
    if not order_doc:
        raise NotFoundError("Payment order not found.")

    if str(order_doc.get("user_id")) != str(current_user["_id"]):
        raise PermissionDeniedError("This payment order does not belong to your account.")
    order_email = str(order_doc.get("user_email") or "").strip().lower()
    current_email = str(current_user.get("email") or "").strip().lower()
    if order_email and current_email and order_email != current_email:
        raise PermissionDeniedError("This payment order belongs to a different email account.")

    if order_doc.get("status") == "PAID":
        receipt = await db.payments.find_one({"order_id": order_doc["_id"]})
        if receipt:
            receipt["id"] = receipt["_id"]
        return {
            "success": True,
            "message": f"{order_doc['plan_display_name']} is already active!",
            "receipt": receipt,
            "plan": order_doc["plan_name"],
            "subscription_plan": order_doc["plan_name"],
            "subscription_expires_at": receipt.get("subscription_expires_at") if receipt else None,
        }

    # Authoritative server-to-server check with Cashfree
    cf_order = await fetch_cashfree_order(payload.order_id)
    cf_status = str(cf_order.get("order_status", "")).upper()
    cf_currency = str(cf_order.get("order_currency", "")).upper()
    cf_amount_paise = int(round(float(cf_order.get("order_amount", -1)) * 100))

    if cf_currency != "INR":
        raise ApplyZenException(
            status_code=400,
            message="Payment currency mismatch. Only INR payments are accepted.",
            error_code="PAYMENT_CURRENCY_MISMATCH",
        )
    if cf_amount_paise != int(order_doc["final_amount_paise"]):
        raise ApplyZenException(
            status_code=400,
            message="Paid amount does not match the expected order total.",
            error_code="PAYMENT_AMOUNT_MISMATCH",
        )
    if cf_status != "PAID":
        raise ApplyZenException(
            status_code=400,
            message=f"Payment is not completed yet (status: {cf_status or 'PENDING'}).",
            error_code="PAYMENT_NOT_PAID",
        )

    # Fetch authoritative payment details (UPI ID, card last4, bank, wallet, cf_payment_id)
    payments = await fetch_cashfree_order_payments(payload.order_id)
    successful_payment = next(
        (p for p in payments if str(p.get("payment_status", "")).upper() == "SUCCESS"),
        payments[0] if payments else {"cf_payment_id": payload.order_id, "payment_group": order_doc.get("preferred_method")},
    )

    receipt = await finalize_paid_order(
        order_doc=order_doc,
        payment_details=successful_payment,
        source="cashfree_verify",
    )
    return {
        "success": True,
        "message": f"Payment verified! {order_doc['plan_display_name']} is now active.",
        "transaction_id": receipt["transaction_id"],
        "receipt": receipt,
        "plan": order_doc["plan_name"],
        "subscription_plan": order_doc["plan_name"],
        "subscription_expires_at": receipt["subscription_expires_at"],
    }


# --- Cashfree Webhook (Server-to-Server Reconciliation Backup) ---
@sub_router.post("/webhook")
async def cashfree_webhook(
    request: Request,
    x_webhook_signature: Optional[str] = Header(None, alias="x-webhook-signature"),
    x_webhook_timestamp: Optional[str] = Header(None, alias="x-webhook-timestamp"),
):
    raw_body = await request.body()
    if not verify_cashfree_webhook_signature(raw_body, x_webhook_timestamp or "", x_webhook_signature or ""):
        raise ApplyZenException(
            status_code=400,
            message="Invalid Cashfree webhook signature.",
            error_code="INVALID_WEBHOOK_SIGNATURE",
        )

    try:
        event_data = json.loads(raw_body.decode("utf-8"))
    except Exception:
        raise ApplyZenException(status_code=400, message="Invalid webhook JSON payload.")

    event_type = str(event_data.get("type", "")).upper()
    data = event_data.get("data") or {}
    order_entity = data.get("order") or {}
    payment_entity = data.get("payment") or {}
    cf_order_id = order_entity.get("order_id")

    db = get_database()
    if event_type == "PAYMENT_SUCCESS_WEBHOOK" and cf_order_id:
        order_doc = await db.payment_orders.find_one({"cashfree_order_id": cf_order_id})
        if order_doc:
            pay_amount_paise = int(round(float(payment_entity.get("payment_amount") or order_entity.get("order_amount") or -1) * 100))
            pay_currency = str(payment_entity.get("payment_currency") or order_entity.get("order_currency") or "").upper()
            pay_status = str(payment_entity.get("payment_status") or "").upper()
            if (
                pay_currency == "INR"
                and pay_amount_paise == int(order_doc["final_amount_paise"])
                and pay_status == "SUCCESS"
            ):
                await finalize_paid_order(order_doc, payment_entity, source="webhook:cashfree")
    elif event_type in ("PAYMENT_FAILED_WEBHOOK", "PAYMENT_USER_DROPPED_WEBHOOK") and cf_order_id:
        await db.payment_orders.update_one(
            {"cashfree_order_id": cf_order_id, "status": {"$ne": "PAID"}},
            {
                "$set": {
                    "status": "FAILED",
                    "failure_reason": payment_entity.get("payment_message") or event_type,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
            },
        )

    return {"received": True, "type": event_type}


# --- User Payment History (Strictly Isolated to Logged-in User + Email) ---
@sub_router.get("/history")
async def get_payment_history(
    current_user: dict = Depends(get_current_user),
):
    from fastapi.responses import JSONResponse

    db = get_database()
    user_id = str(current_user["_id"])
    user_email = (current_user.get("email") or "").strip().lower()

    records = (
        await db.payments.find({"user_id": current_user["_id"]})
        .sort("created_at", -1)
        .limit(100)
        .to_list(100)
    )
    filtered = []
    for r in records:
        rec_uid = str(r.get("user_id") or "")
        rec_email = str(r.get("user_email") or "").strip().lower()
        # Strict isolation: must match authenticated user_id AND exact logged-in email
        if rec_uid != user_id or not user_email or rec_email != user_email:
            continue
        r["id"] = r["_id"]
        filtered.append(r)

    return JSONResponse(
        content=filtered,
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, private",
            "Pragma": "no-cache",
        },
    )


# --- Legacy Dummy Endpoints Locked Down ---
@sub_router.post("/checkout")
async def checkout_disabled():
    raise PermissionDeniedError(
        "Direct simulated checkout is disabled. Use /subscriptions/orders and verified Cashfree checkout."
    )


@sub_router.post("/upgrade")
async def upgrade_disabled():
    raise PermissionDeniedError(
        "Direct plan upgrades without verified payment or a valid 100%-off admin coupon are disabled."
    )


# =====================================================================
# ADMIN-ONLY COUPON MANAGEMENT & PAYMENT AUDIT ROUTES
# =====================================================================
@sub_router.get("/admin/coupons")
async def admin_list_coupons(admin_user: dict = Depends(get_current_admin)):
    db = get_database()
    coupons = await db.coupons.find({}).sort("created_at", -1).to_list(200)
    for c in coupons:
        c["id"] = c["_id"]
    return coupons


@sub_router.post("/admin/coupons")
async def admin_create_coupon(
    payload: AdminCreateCouponRequest,
    admin_user: dict = Depends(get_current_admin),
):
    db = get_database()
    if payload.code and payload.code.strip():
        code = normalize_coupon_code(payload.code)
    else:
        for _ in range(10):
            candidate = generate_coupon_code("AZ")
            if not await db.coupons.find_one({"code": candidate}):
                code = candidate
                break
        else:
            code = f"AZ-{uuid.uuid4().hex[:8].upper()}"

    existing = await db.coupons.find_one({"code": code})
    if existing:
        raise DuplicateError(f"Coupon code '{code}' already exists.")

    if payload.discount_type == "percent" and payload.discount_value > 100:
        raise ApplyZenException(
            status_code=400,
            message="Percentage discount cannot exceed 100%.",
            error_code="INVALID_DISCOUNT_VALUE",
        )

    clean_plans = []
    for pid in payload.applicable_plans or []:
        p_clean = str(pid).strip().lower()
        if p_clean:
            if p_clean not in PLAN_BY_ID or PLAN_BY_ID[p_clean]["amount_paise"] <= 0:
                raise ApplyZenException(
                    status_code=400,
                    message=f"Invalid paid plan ID '{pid}' for coupon restriction.",
                    error_code="INVALID_PLAN_ID",
                )
            if p_clean not in clean_plans:
                clean_plans.append(p_clean)

    now_iso = datetime.now(timezone.utc).isoformat()
    coupon_doc = {
        "_id": str(uuid.uuid4()),
        "code": code,
        "description": (payload.description or "").strip(),
        "discount_type": payload.discount_type,
        "discount_value": round(float(payload.discount_value), 2),
        "max_discount_inr": payload.max_discount_inr if payload.discount_type == "percent" else None,
        "min_amount_inr": int(payload.min_amount_inr or 0),
        "applicable_plans": clean_plans,
        "max_uses": payload.max_uses,
        "max_uses_per_user": int(payload.max_uses_per_user),
        "used_count": 0,
        "expires_at": payload.expires_at.strip() if payload.expires_at and payload.expires_at.strip() else None,
        "is_active": bool(payload.is_active),
        "created_by": admin_user["_id"],
        "created_by_email": admin_user.get("email"),
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    await db.coupons.insert_one(coupon_doc)
    coupon_doc["id"] = coupon_doc["_id"]
    return coupon_doc


@sub_router.patch("/admin/coupons/{coupon_id}")
async def admin_update_coupon(
    coupon_id: str,
    payload: AdminUpdateCouponRequest,
    admin_user: dict = Depends(get_current_admin),
):
    db = get_database()
    coupon = await db.coupons.find_one({"_id": coupon_id})
    if not coupon:
        raise NotFoundError("Coupon not found.")

    updates = {"updated_at": datetime.now(timezone.utc).isoformat()}
    if payload.description is not None:
        updates["description"] = payload.description.strip()
    if payload.max_uses is not None:
        updates["max_uses"] = payload.max_uses
    if payload.max_uses_per_user is not None:
        updates["max_uses_per_user"] = payload.max_uses_per_user
    if payload.expires_at is not None:
        updates["expires_at"] = payload.expires_at.strip() or None
    if payload.is_active is not None:
        updates["is_active"] = bool(payload.is_active)

    await db.coupons.update_one({"_id": coupon_id}, {"$set": updates})
    updated = await db.coupons.find_one({"_id": coupon_id})
    updated["id"] = updated["_id"]
    return updated


@sub_router.delete("/admin/coupons/{coupon_id}")
async def admin_delete_coupon(
    coupon_id: str,
    admin_user: dict = Depends(get_current_admin),
):
    db = get_database()
    res = await db.coupons.delete_one({"_id": coupon_id})
    if res.deleted_count == 0:
        raise NotFoundError("Coupon not found.")
    return {"success": True, "deleted_id": coupon_id}


@sub_router.get("/admin/coupons/{coupon_id}/redemptions")
async def admin_coupon_redemptions(
    coupon_id: str,
    admin_user: dict = Depends(get_current_admin),
):
    db = get_database()
    coupon = await db.coupons.find_one({"_id": coupon_id})
    if not coupon:
        raise NotFoundError("Coupon not found.")
    redemptions = (
        await db.coupon_redemptions.find({"coupon_id": coupon_id})
        .sort("redeemed_at", -1)
        .to_list(200)
    )
    for r in redemptions:
        r["id"] = r["_id"]
        user = await db.users.find_one({"_id": r["user_id"]}, {"email": 1, "full_name": 1})
        if user:
            r["user_email"] = user.get("email")
            r["user_name"] = user.get("full_name")
    return {"coupon": {**coupon, "id": coupon["_id"]}, "redemptions": redemptions}


@sub_router.get("/admin/payments")
async def admin_list_payments(admin_user: dict = Depends(get_current_admin)):
    db = get_database()
    payments = await db.payments.find({}).sort("created_at", -1).limit(200).to_list(200)
    total_paise = 0
    for p in payments:
        p["id"] = p["_id"]
        if p.get("currency") == "INR" and p.get("status") == "PAID":
            total_paise += int(p.get("amount_paise") or round(float(p.get("amount", 0)) * 100))
    return {
        "payments": payments,
        "total_revenue_paise": total_paise,
        "total_revenue_formatted": format_inr(total_paise),
    }


# --- Support ---
@support_router.get("/tickets")
async def list_tickets(current_user: dict = Depends(get_current_user)):
    db = get_database()
    tickets = await db.support_requests.find({"user_id": current_user["_id"]}).to_list(50)
    for t in tickets:
        t["id"] = t["_id"]
    return tickets


@support_router.post("/tickets")
async def create_ticket(
    category: str = Body(..., embed=True),
    subject: str = Body(..., embed=True),
    message: str = Body(..., embed=True),
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    ticket_id = str(uuid.uuid4())
    ticket_doc = {
        "_id": ticket_id,
        "user_id": current_user["_id"],
        "category": category,
        "subject": subject,
        "message": message,
        "status": "OPEN",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.support_requests.insert_one(ticket_doc)
    ticket_doc["id"] = ticket_id
    return ticket_doc
