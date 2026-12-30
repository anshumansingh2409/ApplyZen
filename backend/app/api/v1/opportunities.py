"""
ApplyZen Opportunity Endpoints
"""
from typing import List
from datetime import datetime, timezone
import re
import uuid
from bson import Binary
from fastapi import APIRouter, Depends, Body, UploadFile, File, Query, Response
from app.auth.dependencies import get_current_user
from app.database.repositories.opportunity_repository import opportunity_repo
from app.database.mongodb import get_database
from app.ai.agents.orchestrator_agent import career_orchestrator
from app.core.exceptions import ApplyZenException, NotFoundError, PermissionDeniedError
from app.cache.redis import redis_manager
from app.services.inbox_state import (
    get_active_connected_accounts,
    build_account_regex_filter,
    invalidate_user_opportunity_cache,
    ensure_compass_email_view,
)

router = APIRouter(prefix="/opportunities", tags=["Opportunities"])


@router.get("")
async def list_opportunities(current_user: dict = Depends(get_current_user)):
    user_id = current_user["_id"]
    db = get_database()

    # Strictly show opportunities ONLY when an email account (Gmail / Outlook) is connected
    active_accounts = await get_active_connected_accounts(user_id)
    if not active_accounts:
        return []

    for acc in active_accounts:
        await ensure_compass_email_view(user_id, acc)

    accounts_key = ",".join(sorted(active_accounts))
    cache_key = f"cache:opps:{user_id}:{accounts_key}"

    # Fetch opportunities strictly scoped to the currently connected mailbox(es)
    opps = await opportunity_repo.list_by_user(user_id, connected_accounts=active_accounts)
    cleaned_opps = []
    has_cleanup = False

    for opp in opps:
        opp["id"] = opp["_id"]
        opp_account = opp.get("connected_account") or active_accounts[0]
        opp_provider = opp.get("provider", "gmail")
        text_check = f"{opp.get('company', '')} {opp.get('role', '')} {opp.get('job_title', '')} {opp.get('source_email', '')}".lower()
        if "admit card" in text_check or "hall ticket" in text_check or "hallticket" in text_check:
            has_cleanup = True
            from app.database.repositories.application_repository import application_repo
            import uuid
            app_id = str(uuid.uuid4())
            await application_repo.create({
                "_id": app_id,
                "user_id": user_id,
                "connected_account": opp_account,
                "provider": opp_provider,
                "company": opp.get("company", "Company"),
                "role": opp.get("role", "Admit Card / Online Assessment"),
                "status": "ADMIT_CARD",
                "is_admit_card": True,
                "application_url": opp.get("application_url"),
                "admit_card_details": {
                    "company": opp.get("company", "Company"),
                    "role": opp.get("role", "Admit Card / Online Assessment"),
                    "test_url": opp.get("application_url"),
                    "exam_date": opp.get("deadline_raw") or "Scheduled (Check Admit Card)",
                    "subject": opp.get("job_title") or "Admit Card Issued"
                },
                "match_score": 90,
                "timeline": [
                    {
                        "title": "🎫 Admit Card / Hall Ticket Issued",
                        "description": f"Assessment schedule: {opp.get('deadline_raw') or 'Available'}. Notice: {opp.get('job_title', 'Admit Card')}",
                        "status_tag": "ADMIT_CARD",
                        "timestamp": datetime.now(timezone.utc).isoformat()
                    }
                ],
                "created_at": opp.get("email_received_at") or datetime.now(timezone.utc).isoformat(),
                "updated_at": datetime.now(timezone.utc).isoformat()
            })
            await db.opportunities.delete_one({"_id": opp["_id"]})
            continue

        # Purge & migrate any interview/challenge opportunities into applications collection
        is_interview_opp = any(k in text_check for k in ["penthara", "technical challenge round", "interview round", "micro1", "outlier"])
        if is_interview_opp:
            has_cleanup = True
            from app.database.repositories.application_repository import application_repo
            import uuid
            app_id = str(uuid.uuid4())
            comp_name = "Penthara Technologies" if "penthara" in text_check else ("micro1" if "micro1" in text_check else ("Outlier" if "outlier" in text_check else opp.get("company", "Company")))
            round_name = "Technical Challenge Round" if "technical challenge" in text_check else "Interview / Screening Round"
            date_str = opp.get("deadline_raw") or "Scheduled"
            is_attended = any(d in date_str.lower() for d in ["completed", "attended"])

            await application_repo.create({
                "_id": app_id,
                "user_id": user_id,
                "connected_account": opp_account,
                "provider": opp_provider,
                "company": comp_name,
                "role": opp.get("role") or "Software Developer Intern",
                "round_name": round_name,
                "status": "INTERVIEW",
                "is_interview": True,
                "is_attended": is_attended,
                "application_url": opp.get("application_url"),
                "google_form_url": opp.get("google_form_url") or opp.get("application_url"),
                "interview_details": {
                    "company": comp_name,
                    "role": opp.get("role") or "Software Developer Intern",
                    "round_name": round_name,
                    "interview_date": date_str,
                    "is_attended": is_attended,
                    "subject": opp.get("job_title")
                },
                "match_score": 95,
                "applied_date": date_str if date_str != "Scheduled" else datetime.now(timezone.utc).strftime("%d %b %Y"),
                "timeline": [
                    {
                        "title": f"🎙️ {round_name} {'Completed / Attended' if is_attended else 'Scheduled'}",
                        "description": f"Recruitment Round: {round_name}. Scheduled Date: {date_str}. Company: {comp_name}.",
                        "status_tag": "INTERVIEW",
                        "timestamp": datetime.now(timezone.utc).isoformat()
                    }
                ],
                "created_at": opp.get("email_received_at") or datetime.now(timezone.utc).isoformat(),
                "updated_at": datetime.now(timezone.utc).isoformat()
            })
            await db.opportunities.delete_one({"_id": opp["_id"]})
            continue

        cleaned_opps.append(opp)

    if has_cleanup:
        await invalidate_user_opportunity_cache(user_id, active_accounts)
    else:
        # Cache cleaned opportunities scoped by connected account(s)
        await redis_manager.set_json(cache_key, cleaned_opps, ex=30)

    return cleaned_opps


@router.delete("/cleanup-mock")
async def cleanup_mock_opportunities(current_user: dict = Depends(get_current_user)):
    """
    Removes demo/mock seeded opportunities (Stripe, Razorpay, Google mock) and related notifications for the current user.
    """
    user_id = current_user["_id"]
    db = get_database()
    mock_names = ["Stripe", "Razorpay", "Google", "Leading Tech Enterprise"]
    res = await db.opportunities.delete_many({
        "user_id": user_id,
        "company": {"$in": mock_names}
    })
    # Also cleanup any mock seeded notifications
    await db.notifications.delete_many({
        "user_id": user_id,
        "$or": [
            {"title": {"$regex": "Stripe|Razorpay|Google|Ground Truth", "$options": "i"}},
            {"message": {"$regex": "Stripe|Razorpay|Google|Ground Truth", "$options": "i"}},
            {"type": {"$in": ["OPPORTUNITY_DETECTED", "ACTION_REQUIRED", "VERIFICATION_SUCCESS"]}}
        ]
    })
    # Invalidate cache
    await redis_manager.delete(f"cache:opps:{user_id}")
    return {
        "success": True,
        "deleted_count": res.deleted_count,
        "message": f"Purged {res.deleted_count} mock/sample opportunities and alerts."
    }


@router.delete("/clear-all")
async def clear_all_opportunities(current_user: dict = Depends(get_current_user)):
    """
    Clears opportunities, related applications, notifications, and ingested email cache
    strictly for the currently connected mailbox (preserving other saved accounts' data).
    """
    user_id = current_user["_id"]
    db = get_database()
    active_accounts = await get_active_connected_accounts(user_id)
    if active_accounts:
        acc_filter = build_account_regex_filter(active_accounts)
        scope = {"user_id": user_id, "connected_account": acc_filter}
    else:
        scope = {"user_id": user_id}

    res = await db.opportunities.delete_many(scope)
    await db.applications.delete_many(scope)
    await db.ingested_emails.delete_many(scope)
    await db.notifications.delete_many(scope)
    await invalidate_user_opportunity_cache(user_id, active_accounts)
    return {
        "success": True,
        "deleted_count": res.deleted_count,
        "message": f"Cleared {res.deleted_count} opportunities, alerts, and reset email sync history."
    }


@router.get("/{opportunity_id}")
async def get_opportunity(opportunity_id: str, current_user: dict = Depends(get_current_user)):
    cache_key = f"cache:opp:{opportunity_id}"
    cached = await redis_manager.get_json(cache_key)
    if cached:
        return cached

    opp = await opportunity_repo.get_by_id(opportunity_id)
    if not opp or opp.get("user_id") != current_user["_id"]:
        raise NotFoundError("Opportunity not found")
    opp["id"] = opp["_id"]
    await redis_manager.set_json(cache_key, opp, ex=120)
    return opp


@router.delete("/{opportunity_id}")
async def delete_opportunity(opportunity_id: str, current_user: dict = Depends(get_current_user)):
    user_id = current_user["_id"]
    opp = await opportunity_repo.get_by_id(opportunity_id)
    if not opp or opp.get("user_id") != user_id:
        raise NotFoundError("Opportunity not found")

    await opportunity_repo.delete(opportunity_id)
    await invalidate_user_opportunity_cache(user_id, [opp.get("connected_account")] if opp.get("connected_account") else None)
    await redis_manager.delete(f"cache:opp:{opportunity_id}")
    return {"success": True, "message": "Opportunity deleted successfully."}


@router.post("/process-email")
async def process_email(
    email_text: str = Body(..., embed=True),
    source_email: str = Body("recruiter@company.com", embed=True),
    current_user: dict = Depends(get_current_user)
):
    """
    Simulates or handles incoming email text for opportunity extraction and pipeline initialization.
    Associates with the user's currently connected email account if one is active.
    """
    user_id = current_user["_id"]
    active_accounts = await get_active_connected_accounts(user_id)
    connected_account = active_accounts[0] if active_accounts else None
    result = await career_orchestrator.process_email_opportunity(
        user_id=user_id,
        email_content=email_text,
        source_email=source_email,
        connected_account=connected_account
    )
    # Invalidate cache so latest extracted opps show up immediately
    await invalidate_user_opportunity_cache(user_id, active_accounts)
    return result


@router.post("/{opportunity_id}/accept")
async def accept_and_submit_opportunity(
    opportunity_id: str,
    current_user: dict = Depends(get_current_user)
):
    """
    User manually accepts and submits the prefilled application for this opportunity.
    Transitions status to SUBMITTED / APPLIED immediately.
    """
    user_id = current_user["_id"]
    opp = await opportunity_repo.get_by_id(opportunity_id)
    if not opp or opp.get("user_id") != user_id:
        raise NotFoundError("Opportunity not found")

    app_id = opp.get("application_id")
    from app.database.repositories.application_repository import application_repo
    from app.services.application_service import application_service
    import uuid

    app_doc = await application_repo.get_by_id(app_id) if app_id else None
    if not app_doc:
        # If no application record exists yet, create one
        app_id = str(uuid.uuid4())
        fields = opp.get("form_fields", [])
        new_app = {
            "_id": app_id,
            "user_id": user_id,
            "connected_account": opp.get("connected_account"),
            "provider": opp.get("provider", "gmail"),
            "opportunity_id": opportunity_id,
            "company": opp.get("company", "Company"),
            "role": opp.get("role", "Software Engineer"),
            "status": "SUBMITTED",
            "form_fields": fields,
            "application_url": opp.get("application_url"),
            "google_form_url": opp.get("google_form_url"),
            "match_score": opp.get("match_score", 90),
            "timeline": [
                {
                    "title": "Application Accepted and Submitted",
                    "description": f"Candidate reviewed and submitted application for {opp.get('company')}.",
                    "status_tag": "SUBMITTED",
                    "timestamp": datetime.now(timezone.utc).isoformat()
                }
            ],
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat()
        }
        await application_repo.create(new_app)
        await opportunity_repo.update(opportunity_id, {"application_id": app_id})
        result = await application_service.review_and_submit(
            app_id=app_id,
            user_id=user_id,
            updated_fields=fields,
            approved=True
        )
    else:
        fields = app_doc.get("form_fields", opp.get("form_fields", []))
        result = await application_service.review_and_submit(
            app_id=app_id,
            user_id=user_id,
            updated_fields=fields,
            approved=True
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    await opportunity_repo.update(opportunity_id, {
        "status": "APPLIED",
        "is_submitted": True,
        "submitted_at": now_iso,
        "updated_at": now_iso
    })
    await invalidate_user_opportunity_cache(user_id, [opp.get("connected_account")] if opp.get("connected_account") else None)
    await redis_manager.delete(f"cache:opp:{opportunity_id}")
    return {
        "success": True,
        "status": "SUBMITTED",
        "is_submitted": True,
        "submitted_at": now_iso,
        "message": f"Application for {opp.get('company')} accepted and submitted!"
    }


@router.post("/{opportunity_id}/generate-answer")
async def generate_answer_for_field(
    opportunity_id: str,
    payload: dict = Body(...),
    current_user: dict = Depends(get_current_user)
):
    """
    Generates an AI-assisted answer for a descriptive form question (e.g. 'Reason For Registering'),
    strictly respecting any character limit (`max_chars`) from the form or label.
    """
    user_id = current_user["_id"]
    opp = await opportunity_repo.get_by_id(opportunity_id)
    if not opp or opp.get("user_id") != user_id:
        raise NotFoundError("Opportunity not found")

    question_label = str(payload.get("question_label") or payload.get("label") or "Reason For Registering").strip()
    help_text = str(payload.get("help_text") or "").strip()
    max_chars = payload.get("max_chars")

    from app.database.repositories.career_profile_repository import career_profile_repo
    from app.database.repositories.resume_repository import resume_repo
    from app.services.form_ai_helper import generate_form_answer, extract_char_limit

    career_profile = await career_profile_repo.get_by_user_id(user_id) or {}
    user_resumes = await resume_repo.list_by_user(user_id)
    selected_res_id = opp.get("selected_resume_id")
    best_resume = next((r for r in user_resumes if r.get("_id") == selected_res_id), None) or (user_resumes[0] if user_resumes else {})

    effective_limit = extract_char_limit(question_label, help_text, max_chars)
    answer, source = await generate_form_answer(
        question_label=question_label,
        company=opp.get("company", ""),
        role=opp.get("role", ""),
        career_profile=career_profile,
        resume_doc=best_resume,
        max_chars=effective_limit,
        help_text=help_text,
    )
    return {
        "success": True,
        "answer": answer,
        "source": source,
        "max_chars": effective_limit,
        "char_count": len(answer),
    }


@router.post("/{opportunity_id}/inspect-form")
async def inspect_and_prefill_opportunity_form(
    opportunity_id: str,
    current_user: dict = Depends(get_current_user)
):
    """
    Triggers the AI agent to re-open the Google Form / Typeform / HTML form URL, extract fields,
    ground them with Career Ground Truth & matched Resume, and generate the pre-filled URL.
    """
    user_id = current_user["_id"]
    opp = await opportunity_repo.get_by_id(opportunity_id)
    if not opp or opp.get("user_id") != user_id:
        raise NotFoundError("Opportunity not found")

    raw_app_url = opp.get("application_url")
    raw_gf_url = opp.get("google_form_url")
    raw_pf_url = opp.get("prefilled_url")
    # Prefer raw application_url when inspecting so prefilled URL params aren't re-parsed awkwardly
    target_url = raw_app_url or raw_gf_url or raw_pf_url
    if not target_url:
        return {"success": False, "message": "No application or Google Form URL found for this opportunity."}

    from app.database.repositories.career_profile_repository import career_profile_repo
    from app.database.repositories.user_repository import user_repo
    from app.database.repositories.resume_repository import resume_repo
    from app.database.repositories.application_repository import application_repo
    from app.ai.agents.form_agent import form_agent

    career_profile = await career_profile_repo.get_by_user_id(user_id) or {}
    real_user = await user_repo.get_by_id(user_id) or {}
    user_doc = {
        "full_name": career_profile.get("full_name") or real_user.get("full_name") or "",
        "email": real_user.get("email") or ""
    }
    user_resumes = await resume_repo.list_by_user(user_id)
    selected_res_id = opp.get("selected_resume_id")
    best_resume = next((r for r in user_resumes if r.get("_id") == selected_res_id), None) or (user_resumes[0] if user_resumes else {})

    inspect_res = await form_agent.inspect_and_auto_fill(
        form_url=target_url,
        company=opp["company"],
        role=opp["role"],
        career_profile=career_profile,
        user=user_doc,
        selected_resume=best_resume,
        opp_context=opp
    )

    mapped_fields = inspect_res.get("form_fields", [])
    prefilled_url = inspect_res.get("prefilled_url") or target_url
    form_title = inspect_res.get("form_title") or opp.get("form_title")
    form_source = inspect_res.get("form_source") or "external_portal"
    is_google_form_link = ("docs.google.com/forms" in (prefilled_url or "").lower()) or ("forms.gle/" in (prefilled_url or "").lower())

    update_payload = {
        "prefilled_url": prefilled_url,
        "form_fields": mapped_fields,
        "form_title": form_title,
        "form_source": form_source,
        "form_status": "FORM_FILLED",
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    if is_google_form_link:
        update_payload["google_form_url"] = prefilled_url

    await opportunity_repo.update(opportunity_id, update_payload)

    app_id = opp.get("application_id")
    if app_id:
        app_update = {
            "prefilled_url": prefilled_url,
            "form_fields": mapped_fields,
            "form_title": form_title,
            "form_source": form_source,
            "updated_at": datetime.now(timezone.utc).isoformat()
        }
        if is_google_form_link:
            app_update["google_form_url"] = prefilled_url
        await application_repo.update(app_id, app_update)

    await redis_manager.delete(f"cache:opps:{user_id}")
    await redis_manager.delete(f"cache:opp:{opportunity_id}")

    return {
        "success": True,
        "form_title": form_title,
        "form_source": form_source,
        "prefilled_url": prefilled_url,
        "questions_count": len(mapped_fields),
        "form_fields": mapped_fields
    }


MAX_JD_FILE_BYTES = 14 * 1024 * 1024


@router.get("/{opportunity_id}/jd-file")
async def get_opportunity_jd_file(
    opportunity_id: str,
    download: bool = Query(False),
    current_user: dict = Depends(get_current_user),
):
    """Serves the exact original JD PDF file attached to an opportunity (as-is)."""
    opp = await opportunity_repo.get_by_id(opportunity_id)
    if not opp:
        raise NotFoundError("Opportunity not found")
    if opp.get("user_id") != current_user["_id"]:
        raise PermissionDeniedError("Unauthorized access to this opportunity")

    db = get_database()
    file_doc = await db.opportunity_files.find_one({"opportunity_id": opportunity_id})
    if not file_doc or file_doc.get("content") is None:
        raise ApplyZenException(
            status_code=404,
            message="No original PDF file is attached to this opportunity.",
            error_code="JD_FILE_MISSING",
        )

    raw = file_doc["content"]
    raw_bytes = bytes(raw) if not isinstance(raw, (bytes, bytearray)) else bytes(raw)
    file_name = re.sub(r"[^a-zA-Z0-9_.-]", "_", file_doc.get("file_name") or opp.get("jd_attachment_filename") or "Job_Description.pdf")
    media_type = file_doc.get("content_type") or "application/pdf"
    disposition = "attachment" if download else "inline"

    return Response(
        content=raw_bytes,
        media_type=media_type,
        headers={
            "Content-Disposition": f'{disposition}; filename="{file_name}"',
            "Content-Length": str(len(raw_bytes)),
            "Cache-Control": "private, max-age=3600",
        },
    )


@router.post("/{opportunity_id}/jd-file")
async def upload_opportunity_jd_file(
    opportunity_id: str,
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    """Attaches/replaces an opportunity's exact original JD PDF file in MongoDB."""
    opp = await opportunity_repo.get_by_id(opportunity_id)
    if not opp:
        raise NotFoundError("Opportunity not found")
    if opp.get("user_id") != current_user["_id"]:
        raise PermissionDeniedError("Unauthorized access to this opportunity")

    content = await file.read()
    if not content:
        raise ApplyZenException(status_code=400, message="Uploaded PDF file is empty.", error_code="EMPTY_FILE")
    if len(content) > MAX_JD_FILE_BYTES:
        raise ApplyZenException(status_code=400, message="PDF must be smaller than 14 MB.", error_code="FILE_TOO_LARGE")

    safe_name = re.sub(r"[^a-zA-Z0-9_.-]", "_", file.filename or "Job_Description.pdf")
    media_type = "application/pdf" if (content.startswith(b"%PDF-") or safe_name.lower().endswith(".pdf")) else (file.content_type or "application/octet-stream")
    now_iso = datetime.now(timezone.utc).isoformat()

    db = get_database()
    is_mem = db.opportunity_files.__class__.__name__ == "InMemoryCollection"
    await db.opportunity_files.update_one(
        {"opportunity_id": opportunity_id},
        {
            "$set": {
                "opportunity_id": opportunity_id,
                "user_id": current_user["_id"],
                "file_name": safe_name,
                "content_type": media_type,
                "file_size": len(content),
                "content": content if is_mem else Binary(content),
                "updated_at": now_iso,
            }
        },
        upsert=True,
    )
    await opportunity_repo.update(opportunity_id, {
        "has_jd_file": True,
        "jd_attachment_filename": safe_name,
        "jd_file_url": f"/api/v1/opportunities/{opportunity_id}/jd-file",
        "updated_at": now_iso,
    })
    await invalidate_user_opportunity_cache(current_user["_id"])
    return {
        "success": True,
        "has_jd_file": True,
        "jd_attachment_filename": safe_name,
        "file_size": len(content),
    }
