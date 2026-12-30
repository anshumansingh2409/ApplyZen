"""
ApplyZen Subscriptions, Real Razorpay INR Payments, Admin Coupons & Support Endpoints
"""
import json
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Body, Depends, Header, Request

from app.auth.dependencies import get_current_admin, get_current_user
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
    capture_razorpay_payment,
    evaluate_coupon_for_plan,
    fetch_razorpay_payment,
    finalize_paid_order,
    format_inr,
    generate_coupon_code,
    get_gateway_status,
    get_plan_or_raise,
    normalize_coupon_code,
    require_razorpay_credentials,
    create_razorpay_order,
    verify_checkout_signature,
    verify_webhook_signature,
)

sub_router = APIRouter(prefix="/subscriptions", tags=["Subscriptions"])
support_router = APIRouter(prefix="/support", tags=["Support"])


# --- Public / Authenticated Plans & Gateway Metadata ---
@sub_router.get("/plans")
async def get_plans():
    return PLAN_CATALOG


@sub_router.get("/config")
async def get_payment_config():
    """
    Returns non-secret gateway status, INR plans, and supported Indian payment methods.
    """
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
    result = await evaluate_coupon_for_plan(payload.code, plan, current_user["_id"])
    return result


# --- Real Order Creation (Razorpay INR or Validated 100%-Off Admin Coupon) ---
@sub_router.post("/orders")
async def create_payment_order(
    payload: CreateOrderRequest,
    current_user: dict = Depends(get_current_user),
):
    plan = get_plan_or_raise(payload.plan_id, require_paid=True)
    user_id = current_user["_id"]
    user_email = current_user.get("email", "")
    user_name = current_user.get("full_name", "Applicant")

    # Optional UPI ID format check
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
    receipt_ref = f"az_{uuid.uuid4().hex[:16]}"
    db = get_database()

    # Case 1: 100%-off admin-generated coupon (strictly verified on server)
    if final_paise == 0 and applied_coupon:
        order_doc = {
            "_id": order_id,
            "receipt": receipt_ref,
            "razorpay_order_id": None,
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
            payment_details={"id": f"COUPON-{uuid.uuid4().hex[:10].upper()}", "method": "coupon"},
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

    # Case 2: Paid order -> ALWAYS require real Razorpay gateway (zero dummy fallback!)
    key_id, _ = require_razorpay_credentials()
    rzp_order = await create_razorpay_order(
        amount_paise=final_paise,
        receipt=receipt_ref,
        notes={
            "applyzen_order_id": order_id,
            "user_id": user_id,
            "user_email": user_email,
            "plan_id": plan["id"],
            "coupon_code": applied_coupon or "",
            "preferred_method": payload.payment_method or "upi",
            "upi_app": payload.upi_app or "",
        },
    )
    rzp_order_id = rzp_order["id"]

    order_doc = {
        "_id": order_id,
        "receipt": receipt_ref,
        "razorpay_order_id": rzp_order_id,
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
        "preferred_method": payload.payment_method or "upi",
        "upi_app": payload.upi_app if payload.payment_method == "upi" else None,
        "upi_id": clean_upi_id if payload.payment_method == "upi" else None,
        "status": "CREATED",
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    await db.payment_orders.insert_one(order_doc)

    return {
        "success": True,
        "activated_by_coupon": False,
        "key_id": key_id,
        "gateway_mode": get_gateway_status()["mode"],
        "order_id": rzp_order_id,
        "internal_order_id": order_id,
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
        "preferred_method": payload.payment_method or "upi",
        "upi_app": payload.upi_app if payload.payment_method == "upi" else None,
        "upi_id": clean_upi_id if payload.payment_method == "upi" else None,
        "prefill": {
            "name": user_name,
            "email": user_email,
            "contact": current_user.get("phone") or "",
            "method": payload.payment_method or "upi",
            "vpa": clean_upi_id or "",
        },
    }


# --- Strict Server-Side Payment Verification ---
@sub_router.post("/verify")
async def verify_payment(
    payload: VerifyPaymentRequest,
    current_user: dict = Depends(get_current_user),
):
    """
    Verifies Razorpay HMAC-SHA256 signature AND double-checks the payment directly
    against Razorpay's API before activating the subscription.
    """
    db = get_database()
    order_doc = await db.payment_orders.find_one({"razorpay_order_id": payload.razorpay_order_id})
    if not order_doc:
        raise NotFoundError("Payment order not found.")

    if order_doc["user_id"] != current_user["_id"]:
        raise PermissionDeniedError("This payment order does not belong to your account.")

    # Return existing receipt safely if already finalized (e.g., by webhook)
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
        }

    # 1. Cryptographic signature verification
    sig_ok = verify_checkout_signature(
        payload.razorpay_order_id,
        payload.razorpay_payment_id,
        payload.razorpay_signature,
    )
    if not sig_ok:
        logger.warning(
            f"[PaymentSecurity] Invalid signature attempt by user={current_user['_id']} "
            f"order={payload.razorpay_order_id} payment={payload.razorpay_payment_id}"
        )
        await db.payment_orders.update_one(
            {"_id": order_doc["_id"]},
            {
                "$set": {
                    "last_verification_error": "INVALID_SIGNATURE",
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
            },
        )
        raise ApplyZenException(
            status_code=400,
            message="Payment signature verification failed. Payment was NOT accepted.",
            error_code="INVALID_PAYMENT_SIGNATURE",
        )

    # 2. Authoritative server-to-server check with Razorpay Payments API
    rzp_payment = await fetch_razorpay_payment(payload.razorpay_payment_id)
    if rzp_payment.get("order_id") != payload.razorpay_order_id:
        raise ApplyZenException(
            status_code=400,
            message="Payment does not match the created order.",
            error_code="PAYMENT_ORDER_MISMATCH",
        )
    if str(rzp_payment.get("currency", "")).upper() != "INR":
        raise ApplyZenException(
            status_code=400,
            message="Payment currency mismatch. Only INR payments are accepted.",
            error_code="PAYMENT_CURRENCY_MISMATCH",
        )
    if int(rzp_payment.get("amount", -1)) != int(order_doc["final_amount_paise"]):
        raise ApplyZenException(
            status_code=400,
            message="Paid amount does not match the expected order total.",
            error_code="PAYMENT_AMOUNT_MISMATCH",
        )

    rzp_status = str(rzp_payment.get("status", "")).lower()
    if rzp_status == "authorized":
        rzp_payment = await capture_razorpay_payment(
            payload.razorpay_payment_id,
            int(order_doc["final_amount_paise"]),
        )
        rzp_status = str(rzp_payment.get("status", "")).lower()

    if rzp_status != "captured":
        raise ApplyZenException(
            status_code=400,
            message=f"Payment is not completed yet (status: {rzp_status or 'unknown'}).",
            error_code="PAYMENT_NOT_CAPTURED",
        )

    # 3. Atomically activate subscription & save receipt
    receipt = await finalize_paid_order(
        order_doc=order_doc,
        payment_details=rzp_payment,
        source="checkout_verify",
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


# --- Razorpay Webhook (Backup server-to-server reconciliation) ---
@sub_router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(None, alias="X-Razorpay-Signature"),
):
    raw_body = await request.body()
    if not verify_webhook_signature(raw_body, x_razorpay_signature or ""):
        raise ApplyZenException(
            status_code=400,
            message="Invalid webhook signature.",
            error_code="INVALID_WEBHOOK_SIGNATURE",
        )

    try:
        event_data = json.loads(raw_body.decode("utf-8"))
    except Exception:
        raise ApplyZenException(status_code=400, message="Invalid webhook JSON payload.")

    event_name = event_data.get("event", "")
    db = get_database()

    if event_name in ("payment.captured", "order.paid"):
        payment_entity = event_data.get("payload", {}).get("payment", {}).get("entity", {})
        rzp_order_id = payment_entity.get("order_id") or (
            event_data.get("payload", {}).get("order", {}).get("entity", {}).get("id")
        )
        if rzp_order_id and payment_entity:
            order_doc = await db.payment_orders.find_one({"razorpay_order_id": rzp_order_id})
            if (
                order_doc
                and str(payment_entity.get("currency", "")).upper() == "INR"
                and int(payment_entity.get("amount", -1)) == int(order_doc["final_amount_paise"])
                and str(payment_entity.get("status", "")).lower() == "captured"
            ):
                await finalize_paid_order(order_doc, payment_entity, source=f"webhook:{event_name}")
    elif event_name == "payment.failed":
        payment_entity = event_data.get("payload", {}).get("payment", {}).get("entity", {})
        rzp_order_id = payment_entity.get("order_id")
        if rzp_order_id:
            await db.payment_orders.update_one(
                {"razorpay_order_id": rzp_order_id, "status": {"$ne": "PAID"}},
                {
                    "$set": {
                        "status": "FAILED",
                        "failure_reason": payment_entity.get("error_description") or "Payment failed",
                        "updated_at": datetime.now(timezone.utc).isoformat(),
                    }
                },
            )

    return {"received": True, "event": event_name}


# --- User Payment History ---
@sub_router.get("/history")
async def get_payment_history(current_user: dict = Depends(get_current_user)):
    db = get_database()
    records = (
        await db.payments.find({"user_id": current_user["_id"]})
        .sort("created_at", -1)
        .limit(50)
        .to_list(50)
    )
    for r in records:
        r["id"] = r["_id"]
    return records


# --- Legacy Dummy Endpoints Locked Down ---
@sub_router.post("/checkout")
async def checkout_disabled():
    raise PermissionDeniedError(
        "Direct simulated checkout is disabled. Use /subscriptions/orders and verified Razorpay checkout."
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
        # Ensure collision-free auto-generated code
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
