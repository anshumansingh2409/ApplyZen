"""
ApplyZen Authentication Dependencies
"""
from typing import Optional
from fastapi import Depends, Header
from app.core.config import settings
from app.core.security import decode_access_token
from app.core.exceptions import AuthenticationError
from app.database.repositories.user_repository import user_repo
from app.cache.redis import redis_manager


def is_admin_user(user: Optional[dict]) -> bool:
    """
    Returns True if the user has role='admin' OR their verified email is in ADMIN_EMAILS.
    """
    if not user:
        return False
    if str(user.get("role", "")).strip().lower() == "admin":
        return True
    admin_emails_raw = settings.ADMIN_EMAILS or ""
    if admin_emails_raw.strip():
        allowed = {e.strip().lower() for e in admin_emails_raw.split(",") if e.strip()}
        user_email = str(user.get("email", "")).strip().lower()
        if user_email and user_email in allowed:
            return True
    return False


async def get_current_user(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization:
        raise AuthenticationError("Authorization header missing", "NO_AUTH_HEADER")
    
    parts = authorization.split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise AuthenticationError("Invalid Authorization header format. Expected 'Bearer <token>'", "MALFORMED_HEADER")
    
    token = parts[1]
    payload = decode_access_token(token)
    user_id = payload.get("sub")
    if not user_id:
        raise AuthenticationError("Invalid token payload", "INVALID_PAYLOAD")

    # Fast retrieval from Cloud Redis
    cache_key = f"user:session:{user_id}"
    cached_user = await redis_manager.get_json(cache_key)
    if cached_user:
        return cached_user

    user = await user_repo.get_by_id(user_id)
    if not user:
        raise AuthenticationError("User not found or deactivated", "USER_NOT_FOUND")

    # Cache user for 15 minutes in Redis / in-memory fallback
    await redis_manager.set_json(cache_key, user, ex=900)
    return user


async def get_current_admin(current_user: dict = Depends(get_current_user)) -> dict:
    if not is_admin_user(current_user):
        from app.core.exceptions import PermissionDeniedError
        raise PermissionDeniedError("Admin privileges required to perform this action")
    return current_user
