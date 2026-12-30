"""
ApplyZen Resume Management Endpoints
Persists exact uploaded PDF/document bytes in MongoDB (survives ephemeral cloud restarts)
and serves the original file as-is without generating fake substitute PDFs.
"""
from typing import List, Optional
from datetime import datetime, timezone
from pathlib import Path
import re
import uuid

from bson import Binary
from fastapi import APIRouter, Depends, UploadFile, File, Form, Query, Response

from app.auth.dependencies import get_current_user
from app.core.exceptions import ApplyZenException, NotFoundError, PermissionDeniedError
from app.core.logging import logger
from app.database.mongodb import get_database
from app.database.repositories.resume_repository import resume_repo
from app.schemas.resume import ResumeResponse

router = APIRouter(prefix="/resumes", tags=["Resumes"])

STORAGE_DIR = Path("storage/resumes")
STORAGE_DIR.mkdir(parents=True, exist_ok=True)

# MongoDB single-document limit is 16 MB; cap raw uploads at 14 MB safely.
MAX_RESUME_BYTES = 14 * 1024 * 1024


def _detect_content_type(filename: str, content: bytes, declared_type: Optional[str]) -> str:
    low_name = (filename or "").lower()
    if content.startswith(b"%PDF-") or low_name.endswith(".pdf"):
        return "application/pdf"
    if low_name.endswith(".docx"):
        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    if low_name.endswith(".doc"):
        return "application/msword"
    if declared_type and declared_type != "application/octet-stream":
        return declared_type
    return "application/octet-stream"


def _safe_ascii_filename(filename: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_.-]", "_", filename or "resume.pdf")


async def _load_stored_file_bytes(resume_id: str, resume: dict) -> Optional[tuple[bytes, str]]:
    """
    Loads the exact original uploaded file bytes from MongoDB (primary persistent store),
    with local disk cache fallback (and auto-backfills MongoDB if found on disk).
    Returns None if no real file exists — never returns a fake/generated substitute PDF.
    """
    db = get_database()
    file_doc = await db.resume_files.find_one({"resume_id": resume_id})
    if file_doc and file_doc.get("content") is not None:
        raw = file_doc["content"]
        raw_bytes = bytes(raw) if not isinstance(raw, (bytes, bytearray)) else bytes(raw)
        if raw_bytes:
            ct = file_doc.get("content_type") or _detect_content_type(
                resume.get("file_name", "resume.pdf"), raw_bytes, resume.get("content_type")
            )
            return raw_bytes, ct

    # Fallback: check local disk cache (for resumes uploaded before MongoDB persistence)
    matches = list(STORAGE_DIR.glob(f"{resume_id}_*"))
    if matches and matches[0].exists():
        raw_bytes = matches[0].read_bytes()
        if raw_bytes:
            ct = _detect_content_type(
                resume.get("file_name", matches[0].name), raw_bytes, resume.get("content_type")
            )
            # Backfill into MongoDB so it survives future restarts
            try:
                is_mem = db.resume_files.__class__.__name__ == "InMemoryCollection"
                await db.resume_files.update_one(
                    {"resume_id": resume_id},
                    {
                        "$set": {
                            "resume_id": resume_id,
                            "user_id": resume.get("user_id"),
                            "file_name": resume.get("file_name", "resume.pdf"),
                            "content_type": ct,
                            "file_size": len(raw_bytes),
                            "content": raw_bytes if is_mem else Binary(raw_bytes),
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        }
                    },
                    upsert=True,
                )
            except Exception as e:
                logger.warning(f"[Resumes] Could not backfill disk file to MongoDB for {resume_id}: {e}")
            return raw_bytes, ct

    return None


@router.get("", response_model=List[ResumeResponse])
async def list_resumes(current_user: dict = Depends(get_current_user)):
    db = get_database()
    resumes = await resume_repo.list_by_user(current_user["_id"], current_user.get("email"))
    for r in resumes:
        rid = str(r["_id"])
        r["id"] = rid
        if not r.get("uploaded_at"):
            r["uploaded_at"] = r.get("created_at") or datetime.now(timezone.utc).isoformat()
        r["file_url"] = f"/api/v1/resumes/{rid}/file"
        # Check if exact original file bytes exist in MongoDB or local disk
        has_db_file = bool(await db.resume_files.find_one({"resume_id": rid}, {"_id": 1}))
        has_disk_file = any(p.exists() for p in STORAGE_DIR.glob(f"{rid}_*"))
        r["has_stored_file"] = has_db_file or has_disk_file
    return resumes


@router.post("", response_model=ResumeResponse)
async def upload_resume(
    title: str = Form(...),
    version_label: str = Form("v1.0"),
    is_preferred: bool = Form(False),
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    content = await file.read()
    if not content:
        raise ApplyZenException(
            status_code=400,
            message="The uploaded file is empty. Please choose a valid PDF or document.",
            error_code="EMPTY_FILE",
        )
    if len(content) > MAX_RESUME_BYTES:
        raise ApplyZenException(
            status_code=400,
            message="File is too large. Please upload a PDF smaller than 14 MB.",
            error_code="FILE_TOO_LARGE",
        )

    resume_id = str(uuid.uuid4())
    safe_filename = _safe_ascii_filename(file.filename or "resume.pdf")
    content_type = _detect_content_type(safe_filename, content, file.content_type)
    now_iso = datetime.now(timezone.utc).isoformat()

    # 1. Persist exact raw bytes in MongoDB (survives Render/cloud restarts!)
    db = get_database()
    is_mem = db.resume_files.__class__.__name__ == "InMemoryCollection"
    await db.resume_files.insert_one({
        "_id": str(uuid.uuid4()),
        "resume_id": resume_id,
        "user_id": current_user["_id"],
        "user_email": current_user.get("email"),
        "file_name": safe_filename,
        "content_type": content_type,
        "file_size": len(content),
        "content": content if is_mem else Binary(content),
        "created_at": now_iso,
        "updated_at": now_iso,
    })

    # 2. Optional local disk cache (never fatal if filesystem is ephemeral/read-only)
    disk_path_str = None
    try:
        STORAGE_DIR.mkdir(parents=True, exist_ok=True)
        file_path = STORAGE_DIR / f"{resume_id}_{safe_filename}"
        file_path.write_bytes(content)
        disk_path_str = str(file_path)
    except Exception as e:
        logger.debug(f"[Resumes] Local disk cache skipped: {e}")

    resume_doc = {
        "_id": resume_id,
        "user_id": current_user["_id"],
        "user_email": current_user.get("email"),
        "title": title.strip() or safe_filename.rsplit(".", 1)[0].replace("_", " "),
        "file_name": safe_filename,
        "file_url": f"/api/v1/resumes/{resume_id}/file",
        "disk_path": disk_path_str,
        "content_type": content_type,
        "file_size": len(content),
        "has_stored_file": True,
        "version_label": version_label.strip() or "v1.0",
        "is_preferred": is_preferred,
        "skills_extracted": [],
        "summary": "",
        "uploaded_at": now_iso,
        "times_used": 0,
    }

    await resume_repo.create(resume_doc)
    if is_preferred:
        await resume_repo.set_preferred(current_user["_id"], resume_id, current_user.get("email"))

    resume_doc["id"] = resume_id
    return resume_doc


@router.get("/{resume_id}/file")
async def get_resume_file(
    resume_id: str,
    download: bool = Query(False),
    current_user: dict = Depends(get_current_user),
):
    resume = await resume_repo.get_by_id(resume_id)
    if not resume:
        raise NotFoundError("Resume not found")

    if (
        resume.get("user_id") != current_user["_id"]
        and resume.get("user_email") != current_user.get("email")
    ):
        raise PermissionDeniedError("Unauthorized access to this resume")

    stored = await _load_stored_file_bytes(resume_id, resume)
    if not stored:
        raise ApplyZenException(
            status_code=404,
            message=(
                "The original uploaded PDF for this resume is no longer available on the server. "
                "Please delete and re-upload it once so it is saved permanently."
            ),
            error_code="RESUME_FILE_MISSING",
        )

    raw_bytes, media_type = stored
    file_name = _safe_ascii_filename(resume.get("file_name", "resume.pdf"))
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


@router.post("/{resume_id}/set-preferred")
async def set_preferred_resume(resume_id: str, current_user: dict = Depends(get_current_user)):
    resume = await resume_repo.get_by_id(resume_id)
    if not resume:
        raise NotFoundError("Resume not found")
    if (
        resume.get("user_id") != current_user["_id"]
        and resume.get("user_email") != current_user.get("email")
    ):
        raise PermissionDeniedError("Unauthorized access to this resume")

    await resume_repo.set_preferred(current_user["_id"], resume_id, current_user.get("email"))
    return {"success": True, "message": "Resume set as preferred"}


@router.delete("/{resume_id}")
async def delete_resume(resume_id: str, current_user: dict = Depends(get_current_user)):
    resume = await resume_repo.get_by_id(resume_id)
    if not resume:
        raise NotFoundError("Resume not found")
    if (
        resume.get("user_id") != current_user["_id"]
        and resume.get("user_email") != current_user.get("email")
    ):
        raise PermissionDeniedError("Unauthorized access to this resume")

    # Remove stored bytes from MongoDB
    db = get_database()
    await db.resume_files.delete_many({"resume_id": resume_id})

    # Remove local disk cache if present
    for f in STORAGE_DIR.glob(f"{resume_id}_*"):
        try:
            f.unlink(missing_ok=True)
        except Exception:
            pass

    await resume_repo.delete(resume_id)
    return {"success": True, "message": "Resume deleted"}
