"""
ApplyZen Career Profile & Knowledge Base Endpoints
"""
import asyncio
from fastapi import APIRouter, Depends, Body
from app.auth.dependencies import get_current_user
from app.cache.redis import redis_manager
from app.database.repositories.career_profile_repository import career_profile_repo
from app.database.repositories.user_repository import user_repo
from app.schemas.career_profile import CareerProfileSchema
from app.services.form_ai_helper import split_full_name

router = APIRouter(prefix="/career-profile", tags=["Career Profile"])

PROFILE_CACHE_TTL = 120


@router.get("", response_model=CareerProfileSchema)
async def get_profile(current_user: dict = Depends(get_current_user)):
    user_id = current_user["_id"]
    user_email = (current_user.get("email") or "").lower().strip()
    cache_key = f"profile:user:{user_id}"
    cached = await redis_manager.get_json(cache_key)
    if cached:
        cached["email"] = user_email
        if cached.get("full_name") or cached.get("first_name") or cached.get("last_name"):
            fn, ln, full = split_full_name(cached.get("full_name"), cached.get("first_name"), cached.get("last_name"))
            if full:
                cached["full_name"] = full
            if fn and not cached.get("first_name"):
                cached["first_name"] = fn
            if ln and not cached.get("last_name"):
                cached["last_name"] = ln
        return cached

    profile = await career_profile_repo.get_by_user_id(user_id)
    if not profile:
        profile = {"user_id": user_id}
    profile["email"] = user_email
    if profile.get("full_name") or profile.get("first_name") or profile.get("last_name"):
        fn, ln, full = split_full_name(profile.get("full_name"), profile.get("first_name"), profile.get("last_name"))
        if full:
            profile["full_name"] = full
        if fn and not profile.get("first_name"):
            profile["first_name"] = fn
        if ln and not profile.get("last_name"):
            profile["last_name"] = ln
    await redis_manager.set_json(cache_key, profile, ex=PROFILE_CACHE_TTL)
    return profile


@router.put("")
async def update_profile(payload: CareerProfileSchema, current_user: dict = Depends(get_current_user)):
    user_id = current_user["_id"]
    user_email = (current_user.get("email") or "").lower().strip()
    data = payload.model_dump(exclude_unset=True)
    # Always keep the authenticated user's normalized email on their single career_profiles row
    if user_email:
        data["email"] = user_email

    # Smart name normalization: surname -> last_name, everything before it -> first_name
    if any(k in data for k in ("full_name", "first_name", "last_name")):
        fn, ln, full = split_full_name(
            full_name=data.get("full_name"),
            first_name=data.get("first_name"),
            last_name=data.get("last_name"),
        )
        if full:
            data["full_name"] = full
        if "first_name" in data or fn:
            data["first_name"] = fn
        if "last_name" in data or ln:
            data["last_name"] = ln

    # Only sync user fields that actually changed, using a single write-only update_one in parallel
    user_patch = {}
    if "avatar_url" in data:
        next_avatar = data["avatar_url"] or None
        if next_avatar != current_user.get("avatar_url"):
            user_patch["avatar_url"] = next_avatar
    if data.get("full_name"):
        clean_name = data["full_name"].strip()
        if clean_name and clean_name != (current_user.get("full_name") or "").strip():
            user_patch["full_name"] = clean_name

    tasks = [career_profile_repo.upsert_by_user_id(user_id, data)]
    if user_patch:
        tasks.append(user_repo.collection.update_one({"_id": user_id}, {"$set": user_patch}))

    results = await asyncio.gather(*tasks)
    updated = results[0]

    # Update cached session & cached profile in memory/Redis immediately (zero DB re-read)
    if user_patch:
        updated_user = {**current_user, **user_patch}
        await redis_manager.set_json(f"user:session:{user_id}", updated_user, ex=900)

    cache_key = f"profile:user:{user_id}"
    cached_profile = await redis_manager.get_json(cache_key)
    if cached_profile:
        await redis_manager.set_json(cache_key, {**cached_profile, **updated}, ex=PROFILE_CACHE_TTL)

    return updated


@router.post("/submission-mode")
async def update_submission_mode(
    payload: dict = Body(...),
    current_user: dict = Depends(get_current_user)
):
    """
    Updates the candidate's preferred submission mode:
    - 'APPROVAL_MODE' (User Accept: AI pre-fills form, user reviews & accepts to submit)
    - 'AUTOMATIC_MODE' (Auto Submit: AI pre-fills form, automatically submits 1 min before deadline/timer)
    """
    user_id = current_user["_id"]
    mode = payload.get("mode", "APPROVAL_MODE")
    profile = await career_profile_repo.get_by_user_id(user_id) or {}
    automation_policy = dict(profile.get("automation_policy") or {})
    automation_policy["application_mode"] = mode
    if "buffer_minutes" in payload:
        automation_policy["auto_submit_deadline_buffer_hours"] = payload["buffer_minutes"] / 60.0
    await career_profile_repo.upsert_by_user_id(user_id, {"automation_policy": automation_policy})
    await redis_manager.delete(f"profile:user:{user_id}")
    return {"success": True, "mode": mode, "message": f"Submission mode updated to {mode}"}
