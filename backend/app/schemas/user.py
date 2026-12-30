"""
ApplyZen User Schemas
"""
from typing import Optional
from datetime import datetime
from pydantic import BaseModel, EmailStr, ConfigDict


class UserBase(BaseModel):
    email: EmailStr
    username: Optional[str] = None
    full_name: str
    is_active: bool = True
    role: str = "user"  # "user" or "admin"


class UserResponse(UserBase):
    id: str
    avatar_url: Optional[str] = None
    created_at: datetime
    subscription_plan: str = "Free"
    subscription_status: Optional[str] = None
    subscription_expires_at: Optional[str] = None
    is_admin: bool = False
    two_factor_enabled: Optional[bool] = False

    model_config = ConfigDict(from_attributes=True)


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
