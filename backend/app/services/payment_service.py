"""
ApplyZen Real INR Payment (Razorpay) & Admin Coupon Service
Strictly enforces server-side pricing, coupon validation, HMAC-SHA256 signature
verification, and Razorpay API double-verification so no dummy/fake payments can succeed.
"""
import hashlib
import hmac
import re
import secrets
import string
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import httpx
from pymongo import ReturnDocument

from app.cache.redis import redis_manager
from app.core.config import settings
from app.core.exceptions import (
    ApplyZenException,
    DuplicateError,
    NotFoundError,
)
from app.core.logging import logger
from app.database.mongodb import get_database
from app.database.repositories.user_repository import user_repo

RAZORPAY_API_BASE = "https://api.razorpay.com/v1"
COUPON_CODE_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9_-]{2,31}$")
UPI_ID_PATTERN = re.compile(r"^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$")

# Single source of truth for subscription plans (all amounts in integer INR & paise).
# The client NEVER supplies prices or final amounts.
PLAN_CATALOG: List[Dict[str, Any]] = [
    {
        "id": "free",
        "plan_name": "Free",
        "name": "Free Tier",
        "price_inr": 0,
        "amount_paise": 0,
        "currency": "INR",
        "price": "₹0",
        "period": "forever",
        "duration_days": 0,
        "description": "Essential career email tracking and manual approval workflows.",
        "features": [
            "1 Connected Email Account (Gmail)",
            "Up to 20 Detected Opportunities / mo",
            "Manual Approval Mode",
            "1 Resume Version",
            "Standard AI Career Assistant",
        ],
        "popular": False,
    },
    {
        "id": "pro",
        "plan_name": "Pro",
        "name": "Pro Copilot",
        "price_inr": 1499,
        "amount_paise": 149900,
        "currency": "INR",
        "price": "₹1,499",
        "period": "month",
        "duration_days": 30,
        "description": "Powerful automation with zero-hallucination form filling.",
        "features": [
            "Gmail & Outlook Integration",
            "Unlimited Detected Opportunities",
            "Automatic & Approval Modes",
            "Up to 5 Resume Versions & Matching",
            "Full CAPTCHA Pausing & Context Delivery",
            "Priority AI Career Assistant",
        ],
        "popular": True,
    },
    {
        "id": "enterprise",
        "plan_name": "Enterprise",
        "name": "Career OS Ultra",
        "price_inr": 3999,
        "amount_paise": 399900,
        "currency": "INR",
        "price": "₹3,999",
        "period": "month",
        "duration_days": 30,
        "description": "Maximum throughput for aggressive career transitions.",
        "features": [
            "Everything in Pro",
            "Unlimited Resume Tailoring",
            "Expedited Playwright Form Automation",
            "Custom Sensitive Field Policy Rules",
            "Dedicated Human Support Ticket Channel",
        ],
        "popular": False,
    },
]

PLAN_BY_ID: Dict[str, Dict[str, Any]] = {p["id"]: p for p in PLAN_CATALOG}

SUPPORTED_PAYMENT_METHODS = [
    {"id": "upi_qr", "label": "Scan & Pay", "description": "UPI QR Code — Fastest Checkout"},
    {"id": "upi", "label": "UPI", "description": "Google Pay, PhonePe, Paytm, super.money, Amazon Pay"},
    {"id": "card", "label": "Cards", "description": "Credit & Debit (Visa, Mastercard, RuPay)"},
    {"id": "netbanking", "label": "Net Banking", "description": "All Indian Banks"},
    {"id": "wallet", "label": "Wallets", "description": "Paytm, Amazon Pay & more"},
]

SUPPORTED_UPI_APPS = [
    {"id": "gpay", "name": "Google Pay", "short": "GPay", "handle_hint": "name@okaxis / @okhdfcbank"},
    {"id": "phonepe", "name": "PhonePe", "short": "PhonePe", "handle_hint": "mobile@ybl / @ibl"},
    {"id": "paytm", "name": "Paytm", "short": "Paytm", "handle_hint": "mobile@ptyes / @ptsbi"},
    {"id": "supermoney", "name": "super.money", "short": "super.money", "handle_hint": "mobile@superyes"},
    {"id": "amazonpay", "name": "Amazon Pay", "short": "Amazon Pay", "handle_hint": "mobile@apl"},
    {"id": "bhim", "name": "BHIM / Other UPI", "short": "BHIM / UPI", "handle_hint": "name@upi"},
]


def format_inr(paise: int) -> str:
    rupees = paise / 100
    if rupees == int(rupees):
        return f"₹{int(rupees):,}"
    return f"₹{rupees:,.2f}"


def is_placeholder_value(val: Optional[str]) -> bool:
    if not val:
        return True
    cleaned = val.strip().lower()
    return (
        not cleaned
        or "your_" in cleaned
        or "placeholder" in cleaned
        or "replace_me" in cleaned
    )


def get_gateway_status() -> Dict[str, Any]:
    key_id = (settings.RAZORPAY_KEY_ID or "").strip()
    key_secret = (settings.RAZORPAY_KEY_SECRET or "").strip()
    configured = not is_placeholder_value(key_id) and not is_placeholder_value(key_secret)
    if not configured:
        mode = "unconfigured"
    elif key_id.startswith("rzp_live_"):
        mode = "live"
    else:
        mode = "test"
    return {
        "provider": "razorpay",
        "configured": configured,
        "mode": mode,
        "currency": "INR",
        "webhook_configured": not is_placeholder_value(settings.RAZORPAY_WEBHOOK_SECRET),
    }


def require_razorpay_credentials() -> tuple[str, str]:
    status = get_gateway_status()
    if not status["configured"]:
        raise ApplyZenException(
            status_code=503,
            message=(
                "Razorpay payment gateway is not configured on the server yet. "
                "Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in backend/.env to enable real payments."
            ),
            error_code="PAYMENT_GATEWAY_NOT_CONFIGURED",
        )
    return settings.RAZORPAY_KEY_ID.strip(), settings.RAZORPAY_KEY_SECRET.strip()


def get_plan_or_raise(plan_id: str, require_paid: bool = False) -> Dict[str, Any]:
    pid = (plan_id or "").strip().lower()
    plan = PLAN_BY_ID.get(pid)
    if not plan:
        raise NotFoundError(f"Subscription plan '{plan_id}' does not exist.")
    if require_paid and plan["amount_paise"] <= 0:
        raise ApplyZenException(
            status_code=400,
            message="The Free plan does not require payment.",
            error_code="FREE_PLAN_SELECTED",
        )
    return plan


def normalize_coupon_code(code: str) -> str:
    clean = (code or "").strip().upper()
    if not COUPON_CODE_PATTERN.match(clean):
        raise ApplyZenException(
            status_code=400,
            message="Coupon code must be 3-32 characters using only letters (A-Z), numbers (0-9), '-' or '_'.",
            error_code="INVALID_COUPON_FORMAT",
        )
    return clean


def generate_coupon_code(prefix: str = "AZ") -> str:
    alphabet = string.ascii_uppercase + string.digits
    p1 = "".join(secrets.choice(alphabet) for _ in range(4))
    p2 = "".join(secrets.choice(alphabet) for _ in range(4))
    return f"{prefix}-{p1}-{p2}"


def _parse_iso_datetime(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    raw = str(value).strip()
    if not raw:
        return None
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    dt = datetime.fromisoformat(raw)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_discount_paise(coupon: Dict[str, Any], original_amount_paise: int) -> int:
    discount_type = coupon.get("discount_type", "percent")
    discount_value = float(coupon.get("discount_value", 0))
    if discount_type == "percent":
        discount_value = min(max(discount_value, 0.0), 100.0)
        raw_discount = int(round(original_amount_paise * (discount_value / 100.0)))
        max_disc_inr = coupon.get("max_discount_inr")
        if max_disc_inr is not None:
            raw_discount = min(raw_discount, int(round(float(max_disc_inr) * 100)))
    else:
        raw_discount = int(round(discount_value * 100))

    # Keep rupee precision clean and never exceed original price
    discount_paise = max(0, min(raw_discount, original_amount_paise))
    # Ensure Razorpay minimum payable amount of ₹1 (100 paise) unless strictly free (0 paise)
    remaining = original_amount_paise - discount_paise
    if 0 < remaining < 100:
        discount_paise = original_amount_paise - 100
    return discount_paise


async def evaluate_coupon_for_plan(code: str, plan: Dict[str, Any], user_id: str) -> Dict[str, Any]:
    clean_code = normalize_coupon_code(code)
    db = get_database()
    coupon = await db.coupons.find_one({"code": clean_code})
    if not coupon:
        raise ApplyZenException(
            status_code=404,
            message=f"Coupon code '{clean_code}' is invalid.",
            error_code="COUPON_NOT_FOUND",
        )

    if not coupon.get("is_active", False):
        raise ApplyZenException(
            status_code=400,
            message=f"Coupon '{clean_code}' is currently inactive.",
            error_code="COUPON_INACTIVE",
        )

    now = datetime.now(timezone.utc)
    expires_at = _parse_iso_datetime(coupon.get("expires_at"))
    if expires_at and now > expires_at:
        raise ApplyZenException(
            status_code=400,
            message=f"Coupon '{clean_code}' has expired.",
            error_code="COUPON_EXPIRED",
        )

    applicable_plans = [str(p).lower().strip() for p in (coupon.get("applicable_plans") or []) if str(p).strip()]
    if applicable_plans and plan["id"] not in applicable_plans:
        allowed_labels = ", ".join(PLAN_BY_ID[p]["name"] if p in PLAN_BY_ID else p for p in applicable_plans)
        raise ApplyZenException(
            status_code=400,
            message=f"Coupon '{clean_code}' is only valid for: {allowed_labels}.",
            error_code="COUPON_PLAN_MISMATCH",
        )

    original_paise = int(plan["amount_paise"])
    min_amount_paise = int(coupon.get("min_amount_inr", 0)) * 100
    if original_paise < min_amount_paise:
        raise ApplyZenException(
            status_code=400,
            message=f"Minimum plan amount of {format_inr(min_amount_paise)} required for coupon '{clean_code}'.",
            error_code="COUPON_MIN_AMOUNT",
        )

    max_uses = coupon.get("max_uses")
    used_count = int(coupon.get("used_count", 0))
    if max_uses is not None and used_count >= int(max_uses):
        raise ApplyZenException(
            status_code=400,
            message=f"Coupon '{clean_code}' has reached its maximum usage limit.",
            error_code="COUPON_EXHAUSTED",
        )

    max_per_user = int(coupon.get("max_uses_per_user", 1))
    user_redemptions = await db.coupon_redemptions.count_documents({
        "coupon_code": clean_code,
        "user_id": user_id,
    })
    if user_redemptions >= max_per_user:
        raise ApplyZenException(
            status_code=400,
            message=f"You have already used coupon '{clean_code}' the maximum number of times.",
            error_code="COUPON_USER_LIMIT",
        )

    discount_paise = compute_discount_paise(coupon, original_paise)
    final_paise = original_paise - discount_paise

    return {
        "valid": True,
        "coupon_id": coupon["_id"],
        "code": clean_code,
        "description": coupon.get("description", ""),
        "discount_type": coupon.get("discount_type"),
        "discount_value": coupon.get("discount_value"),
        "max_discount_inr": coupon.get("max_discount_inr"),
        "plan_id": plan["id"],
        "plan_name": plan["name"],
        "currency": "INR",
        "original_amount_paise": original_paise,
        "discount_paise": discount_paise,
        "final_amount_paise": final_paise,
        "original_amount_inr": round(original_paise / 100, 2),
        "discount_inr": round(discount_paise / 100, 2),
        "final_amount_inr": round(final_paise / 100, 2),
        "original_formatted": format_inr(original_paise),
        "discount_formatted": format_inr(discount_paise),
        "final_formatted": format_inr(final_paise),
        "is_free_with_coupon": final_paise == 0,
    }


async def consume_coupon_atomically(
    coupon_code: str,
    user_id: str,
    order_id: str,
    plan_id: str,
    discount_paise: int,
) -> bool:
    """
    Atomically increments coupon used_count respecting max_uses and records redemption.
    Idempotent by order_id.
    """
    db = get_database()
    existing_redemption = await db.coupon_redemptions.find_one({"order_id": order_id})
    if existing_redemption:
        return True

    coupon = await db.coupons.find_one({"code": coupon_code})
    if not coupon:
        return False

    max_uses = coupon.get("max_uses")
    # Build atomic guard query for real MongoDB
    update_query: Dict[str, Any] = {"_id": coupon["_id"]}
    if max_uses is not None:
        update_query["used_count"] = {"$lt": int(max_uses)}

    if hasattr(db.coupons, "find_one_and_update"):
        # Handle in-memory mock which may not implement $lt
        if db.coupons.__class__.__name__ == "InMemoryCollection":
            if max_uses is not None and int(coupon.get("used_count", 0)) >= int(max_uses):
                return False
            updated = await db.coupons.find_one_and_update(
                {"_id": coupon["_id"]},
                {"$inc": {"used_count": 1}, "$set": {"updated_at": datetime.now(timezone.utc).isoformat()}},
            )
        else:
            updated = await db.coupons.find_one_and_update(
                update_query,
                {"$inc": {"used_count": 1}, "$set": {"updated_at": datetime.now(timezone.utc).isoformat()}},
                return_document=ReturnDocument.AFTER,
            )
        if not updated:
            return False
    else:
        await db.coupons.update_one(
            {"_id": coupon["_id"]},
            {"$inc": {"used_count": 1}},
        )

    await db.coupon_redemptions.insert_one({
        "_id": str(uuid.uuid4()),
        "coupon_id": coupon["_id"],
        "coupon_code": coupon_code,
        "user_id": user_id,
        "order_id": order_id,
        "plan_id": plan_id,
        "discount_paise": discount_paise,
        "discount_inr": round(discount_paise / 100, 2),
        "redeemed_at": datetime.now(timezone.utc).isoformat(),
    })
    return True


def verify_checkout_signature(razorpay_order_id: str, razorpay_payment_id: str, razorpay_signature: str) -> bool:
    _, key_secret = require_razorpay_credentials()
    payload = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
    expected = hmac.new(key_secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, (razorpay_signature or "").strip())


def verify_webhook_signature(raw_body: bytes, signature: str) -> bool:
    webhook_secret = (settings.RAZORPAY_WEBHOOK_SECRET or "").strip()
    if is_placeholder_value(webhook_secret):
        logger.warning("[PaymentWebhook] Webhook called but RAZORPAY_WEBHOOK_SECRET is not configured.")
        return False
    expected = hmac.new(webhook_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, (signature or "").strip())


async def create_razorpay_order(amount_paise: int, receipt: str, notes: Dict[str, str]) -> Dict[str, Any]:
    key_id, key_secret = require_razorpay_credentials()
    payload = {
        "amount": int(amount_paise),
        "currency": "INR",
        "receipt": receipt[:40],
        "notes": notes,
    }
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{RAZORPAY_API_BASE}/orders",
                json=payload,
                auth=(key_id, key_secret),
            )
    except httpx.HTTPError as exc:
        logger.error(f"[Razorpay] Order creation network error: {exc}")
        raise ApplyZenException(
            status_code=502,
            message="Unable to reach Razorpay payment gateway. Please try again.",
            error_code="GATEWAY_UNREACHABLE",
        )

    if resp.status_code not in (200, 201):
        err_detail = resp.text
        try:
            err_json = resp.json()
            err_detail = err_json.get("error", {}).get("description") or err_detail
        except Exception:
            pass
        logger.error(f"[Razorpay] Order creation failed ({resp.status_code}): {err_detail}")
        raise ApplyZenException(
            status_code=502,
            message=f"Payment gateway rejected order creation: {err_detail}",
            error_code="GATEWAY_ORDER_FAILED",
        )
    return resp.json()


async def fetch_razorpay_payment(payment_id: str) -> Dict[str, Any]:
    key_id, key_secret = require_razorpay_credentials()
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(
                f"{RAZORPAY_API_BASE}/payments/{payment_id}",
                auth=(key_id, key_secret),
            )
    except httpx.HTTPError as exc:
        logger.error(f"[Razorpay] Fetch payment network error: {exc}")
        raise ApplyZenException(
            status_code=502,
            message="Unable to verify payment status with Razorpay right now.",
            error_code="GATEWAY_VERIFY_UNREACHABLE",
        )

    if resp.status_code != 200:
        logger.error(f"[Razorpay] Fetch payment failed ({resp.status_code}): {resp.text}")
        raise ApplyZenException(
            status_code=400,
            message="Could not verify this payment ID with Razorpay.",
            error_code="PAYMENT_NOT_FOUND_ON_GATEWAY",
        )
    return resp.json()


async def capture_razorpay_payment(payment_id: str, amount_paise: int) -> Dict[str, Any]:
    key_id, key_secret = require_razorpay_credentials()
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{RAZORPAY_API_BASE}/payments/{payment_id}/capture",
                json={"amount": int(amount_paise), "currency": "INR"},
                auth=(key_id, key_secret),
            )
    except httpx.HTTPError as exc:
        logger.error(f"[Razorpay] Capture network error: {exc}")
        raise ApplyZenException(
            status_code=502,
            message="Payment authorized but capture could not be completed. Support will auto-reconcile.",
            error_code="GATEWAY_CAPTURE_FAILED",
        )

    if resp.status_code != 200:
        logger.error(f"[Razorpay] Capture failed ({resp.status_code}): {resp.text}")
        raise ApplyZenException(
            status_code=400,
            message="Payment could not be captured on Razorpay.",
            error_code="GATEWAY_CAPTURE_REJECTED",
        )
    return resp.json()


async def finalize_paid_order(
    order_doc: Dict[str, Any],
    payment_details: Dict[str, Any],
    source: str = "checkout_verify",
) -> Dict[str, Any]:
    """
    Idempotent atomic activation of subscription after cryptographic + API verification.
    """
    db = get_database()
    order_id = order_doc["_id"]
    user_id = order_doc["user_id"]
    rzp_payment_id = payment_details.get("id")

    # Idempotency check: if already paid, return existing receipt
    if order_doc.get("status") == "PAID":
        existing_receipt = await db.payments.find_one({"order_id": order_id})
        if existing_receipt:
            existing_receipt["id"] = existing_receipt["_id"]
            return existing_receipt

    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    # Transition order atomically so duplicate verify + webhook calls cannot double-activate
    if db.payment_orders.__class__.__name__ == "InMemoryCollection":
        latest_order = await db.payment_orders.find_one({"_id": order_id})
        if latest_order and latest_order.get("status") == "PAID":
            existing_receipt = await db.payments.find_one({"order_id": order_id})
            if existing_receipt:
                existing_receipt["id"] = existing_receipt["_id"]
                return existing_receipt
        locked_order = await db.payment_orders.find_one_and_update(
            {"_id": order_id},
            {
                "$set": {
                    "status": "PAID",
                    "razorpay_payment_id": rzp_payment_id,
                    "verified_via": source,
                    "paid_at": now_iso,
                    "updated_at": now_iso,
                }
            },
        )
    else:
        locked_order = await db.payment_orders.find_one_and_update(
            {"_id": order_id, "status": {"$ne": "PAID"}},
            {
                "$set": {
                    "status": "PAID",
                    "razorpay_payment_id": rzp_payment_id,
                    "verified_via": source,
                    "paid_at": now_iso,
                    "updated_at": now_iso,
                }
            },
            return_document=ReturnDocument.AFTER,
        )

    if not locked_order:
        existing_receipt = await db.payments.find_one({"order_id": order_id})
        if existing_receipt:
            existing_receipt["id"] = existing_receipt["_id"]
            return existing_receipt
        raise ApplyZenException(
            status_code=409,
            message="Order is already being processed.",
            error_code="ORDER_ALREADY_PROCESSED",
        )

    coupon_code = locked_order.get("coupon_code")
    if coupon_code:
        await consume_coupon_atomically(
            coupon_code=coupon_code,
            user_id=user_id,
            order_id=order_id,
            plan_id=locked_order["plan_id"],
            discount_paise=int(locked_order.get("discount_paise", 0)),
        )

    # Calculate subscription expiry (extend if same active plan)
    user_doc = await user_repo.get_by_id(user_id)
    duration_days = int(PLAN_BY_ID.get(locked_order["plan_id"], {}).get("duration_days", 30) or 30)
    base_time = now
    if (
        user_doc
        and str(user_doc.get("subscription_plan", "")).lower() == locked_order["plan_name"].lower()
        and user_doc.get("subscription_expires_at")
    ):
        existing_exp = _parse_iso_datetime(user_doc.get("subscription_expires_at"))
        if existing_exp and existing_exp > now:
            base_time = existing_exp
    expires_at_iso = (base_time + timedelta(days=duration_days)).isoformat()

    # Extract authoritative payment instrument details from Razorpay response
    method = payment_details.get("method") or locked_order.get("preferred_method") or "razorpay"
    card_info = payment_details.get("card") or {}
    vpa = payment_details.get("vpa")
    bank = payment_details.get("bank")
    wallet = payment_details.get("wallet")
    final_paise = int(locked_order["final_amount_paise"])
    original_paise = int(locked_order["original_amount_paise"])
    discount_paise = int(locked_order.get("discount_paise", 0))

    tx_id = rzp_payment_id or f"AZPAY-{uuid.uuid4().hex[:12].upper()}"
    receipt_doc = {
        "_id": str(uuid.uuid4()),
        "transaction_id": tx_id,
        "order_id": order_id,
        "razorpay_order_id": locked_order.get("razorpay_order_id"),
        "razorpay_payment_id": rzp_payment_id,
        "user_id": user_id,
        "user_email": locked_order.get("user_email"),
        "plan_id": locked_order["plan_id"],
        "plan": locked_order["plan_name"],
        "plan_display_name": locked_order.get("plan_display_name"),
        "payment_method": method,
        "upi_app": locked_order.get("upi_app") if method == "upi" else None,
        "upi_id": vpa or (locked_order.get("upi_id") if method == "upi" else None),
        "card_last4": card_info.get("last4"),
        "card_network": card_info.get("network"),
        "bank": bank,
        "wallet": wallet,
        "coupon_code": coupon_code,
        "currency": "INR",
        "original_amount_paise": original_paise,
        "discount_paise": discount_paise,
        "amount_paise": final_paise,
        "original_amount_inr": round(original_paise / 100, 2),
        "discount_inr": round(discount_paise / 100, 2),
        "amount": round(final_paise / 100, 2),
        "amount_formatted": format_inr(final_paise),
        "status": "PAID_BY_COUPON" if source == "free_coupon" else "PAID",
        "verified_via": source,
        "subscription_expires_at": expires_at_iso,
        "created_at": now_iso,
    }
    await db.payments.insert_one(receipt_doc)

    # Activate subscription on user record & invalidate Redis session cache
    await user_repo.update(
        user_id,
        {
            "subscription_plan": locked_order["plan_name"],
            "subscription_status": "active",
            "subscription_expires_at": expires_at_iso,
            "last_payment_id": rzp_payment_id or tx_id,
            "updated_at": now_iso,
        },
    )
    await redis_manager.delete(f"user:session:{user_id}")

    receipt_doc["id"] = receipt_doc["_id"]
    return receipt_doc
