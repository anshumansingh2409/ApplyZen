"""
ApplyZen Subscription, Payment & Coupon Schemas
"""
from typing import Optional, List, Literal
from pydantic import BaseModel, Field


class ValidateCouponRequest(BaseModel):
    code: str = Field(..., min_length=2, max_length=32)
    plan_id: str = Field(..., min_length=2, max_length=32)


class CreateOrderRequest(BaseModel):
    plan_id: str = Field(..., min_length=2, max_length=32)
    coupon_code: Optional[str] = Field(None, max_length=32)
    payment_method: Optional[Literal["upi_qr", "upi", "card", "netbanking", "wallet"]] = "upi_qr"
    upi_app: Optional[str] = Field(None, max_length=40)
    upi_id: Optional[str] = Field(None, max_length=100)


class VerifyPaymentRequest(BaseModel):
    razorpay_order_id: str = Field(..., min_length=5, max_length=100)
    razorpay_payment_id: str = Field(..., min_length=5, max_length=100)
    razorpay_signature: str = Field(..., min_length=10, max_length=256)


class AdminCreateCouponRequest(BaseModel):
    code: Optional[str] = Field(None, max_length=32, description="Custom code or leave blank to auto-generate")
    description: Optional[str] = Field("", max_length=200)
    discount_type: Literal["percent", "flat"] = "percent"
    discount_value: float = Field(..., gt=0)
    max_discount_inr: Optional[int] = Field(None, gt=0)
    min_amount_inr: int = Field(0, ge=0)
    applicable_plans: List[str] = Field(default_factory=list)
    max_uses: Optional[int] = Field(None, gt=0)
    max_uses_per_user: int = Field(1, ge=1, le=100)
    expires_at: Optional[str] = None
    is_active: bool = True


class AdminUpdateCouponRequest(BaseModel):
    description: Optional[str] = Field(None, max_length=200)
    max_uses: Optional[int] = Field(None, gt=0)
    max_uses_per_user: Optional[int] = Field(None, ge=1, le=100)
    expires_at: Optional[str] = None
    is_active: Optional[bool] = None
