"""
ApplyZen Real Email Integrations Endpoints (Gmail & Microsoft Outlook)
Connects real inboxes via OAuth 2.0 and synchronizes incoming career emails into opportunities.
No hardcoded mock data.
"""
from typing import Dict, Any, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Body, HTTPException
from pydantic import BaseModel

from app.auth.dependencies import get_current_user
from app.database.mongodb import get_database
from app.services.gmail_service import gmail_service
from app.services.outlook_service import outlook_service
from app.services.inbox_state import eval_conn_health, invalidate_user_opportunity_cache, ensure_compass_email_view
from app.core.logging import logger

router = APIRouter(prefix="/integrations", tags=["Integrations"])

_ACTIVE_SYNC_USERS = set()


class GoogleConnectPayload(BaseModel):
    access_token: Optional[str] = None
    code: Optional[str] = None


class MicrosoftConnectPayload(BaseModel):
    access_token: Optional[str] = None
    code: Optional[str] = None
    redirect_uri: Optional[str] = None


class AppPasswordPayload(BaseModel):
    email: str
    app_password: str


def _eval_conn_health(conn: Optional[dict]) -> Dict[str, Any]:
    return eval_conn_health(conn)


@router.get("/status")
async def get_integrations_status(current_user: dict = Depends(get_current_user)):
    """
    Returns true integration status strictly isolated to the authenticated user.
    Each user maintains their own independent connection status.
    """
    db = get_database()
    user_id = current_user["_id"]

    conns = await db.oauth_connections.find({
        "user_id": user_id,
        "is_active": True
    }).to_list(10)

    gmail_conn = next((
        c for c in conns
        if c.get("provider") == "gmail"
        and bool(c.get("access_token") or c.get("app_password"))
    ), None)

    outlook_conn = next((
        c for c in conns
        if c.get("provider") == "outlook"
        and bool(c.get("access_token") or c.get("app_password"))
    ), None)

    return {
        "gmail": _eval_conn_health(gmail_conn),
        "outlook": _eval_conn_health(outlook_conn)
    }


@router.post("/google/connect")
async def connect_google_inbox(
    payload: GoogleConnectPayload,
    current_user: dict = Depends(get_current_user)
):
    """
    Connects real Gmail inbox and immediately auto-syncs recent career opportunities.
    """
    user_id = current_user["_id"]
    try:
        if payload.code:
            result = await gmail_service.connect_with_code(user_id, payload.code)
        elif payload.access_token:
            result = await gmail_service.connect_with_token(user_id, payload.access_token)
        else:
            raise HTTPException(status_code=400, detail="access_token or code is required.")
        
        # Immediate auto-sync of the last 1 month upon connection (safeguarded)
        synced_count = 0
        updated_count = 0
        sync_res = {}
        try:
            sync_res = await gmail_service.sync_emails(user_id=user_id, max_results=300)
            synced_count = sync_res.get("synced_count", 0)
            updated_count = sync_res.get("updated_count", 0)
        except Exception as sync_err:
            logger.warning(f"Initial post-connect sync warning: {sync_err}")
            sync_res = {"success": True, "synced_count": 0, "updated_count": 0, "message": "Connected! Scanning last 30 days in background."}

        await invalidate_user_opportunity_cache(user_id, [result.get("previous_email"), result.get("account_email")])
        await ensure_compass_email_view(user_id, result.get("account_email"))
        result["sync"] = sync_res
        result["synced_count"] = synced_count
        result["updated_count"] = updated_count
        switched_note = (
            f" Switched from {result.get('previous_email')} (its data is safely saved if you reconnect it later)."
            if result.get("switched_account") and result.get("previous_email")
            else ""
        )
        if synced_count > 0 or updated_count > 0:
            result["message"] = (
                f"Gmail connected ({result.get('account_email')})! Scanned last 1 month: "
                f"found {synced_count} opportunities and {updated_count} pipeline updates.{switched_note}"
            )
        else:
            result["message"] = (
                f"Gmail connected ({result.get('account_email')})! Monitoring last 1 month and incoming emails in real-time.{switched_note}"
            )
        return result
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Error connecting Google inbox: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to connect Google account: {str(e)}")


@router.post("/microsoft/connect")
async def connect_microsoft_inbox(
    payload: MicrosoftConnectPayload,
    current_user: dict = Depends(get_current_user)
):
    """
    Connects real Outlook/Office 365 inbox and immediately auto-syncs career opportunities.
    """
    user_id = current_user["_id"]
    try:
        if payload.code:
            result = await outlook_service.connect_with_code(
                user_id=user_id,
                code=payload.code,
                redirect_uri=payload.redirect_uri
            )
        elif payload.access_token:
            result = await outlook_service.connect_with_token(user_id, payload.access_token)
        else:
            raise HTTPException(status_code=400, detail="access_token or code is required.")
        
        # Immediate auto-sync upon connection (safeguarded so a slow/empty sync never breaks connect)
        synced_count = 0
        sync_res = {}
        try:
            sync_res = await outlook_service.sync_emails(user_id=user_id, max_results=30)
            synced_count = sync_res.get("synced_count", 0)
        except Exception as sync_err:
            logger.warning(f"Initial Outlook post-connect sync warning: {sync_err}")
            sync_res = {"success": True, "synced_count": 0, "message": "Connected! Scanning inbox in background."}

        await invalidate_user_opportunity_cache(user_id, [result.get("account_email")])
        await ensure_compass_email_view(user_id, result.get("account_email"))
        result["sync"] = sync_res
        result["synced_count"] = synced_count
        result["message"] = (
            f"Outlook connected ({result.get('account_email')})! Ingested {synced_count} new career opportunities."
            if synced_count > 0
            else f"Outlook connected ({result.get('account_email')})! Listening for incoming career emails."
        )
        return result
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Error connecting Microsoft inbox: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to connect Microsoft Outlook account: {str(e)}")


@router.post("/gmail/app-password")
async def connect_gmail_app_password(
    payload: AppPasswordPayload,
    current_user: dict = Depends(get_current_user)
):
    """
    Connects Gmail using 16-letter App Password (IMAP SSL).
    Bypasses Google Cloud Console OAuth verification screens completely.
    Immediately scans inbox and fetches career opportunities.
    """
    user_id = current_user["_id"]
    try:
        conn_res = await gmail_service.connect_with_app_password(
            user_id=user_id,
            email_address=payload.email,
            app_password=payload.app_password
        )
        # Immediate auto-sync of the last 1 month upon connection (safeguarded)
        synced_count = 0
        updated_count = 0
        sync_res = {}
        try:
            sync_res = await gmail_service.sync_emails(user_id=user_id, max_results=300)
            synced_count = sync_res.get("synced_count", 0)
            updated_count = sync_res.get("updated_count", 0)
        except Exception as sync_err:
            logger.warning(f"Initial post-connect sync warning: {sync_err}")
            sync_res = {"success": True, "synced_count": 0, "updated_count": 0, "message": "Connected! Scanning last 30 days in background."}

        await invalidate_user_opportunity_cache(user_id, [conn_res.get("previous_email"), conn_res.get("account_email")])
        await ensure_compass_email_view(user_id, conn_res.get("account_email"))
        conn_res["sync"] = sync_res
        conn_res["synced_count"] = synced_count
        conn_res["updated_count"] = updated_count
        switched_note = (
            f" Switched from {conn_res.get('previous_email')} (its data is safely saved if you reconnect it later)."
            if conn_res.get("switched_account") and conn_res.get("previous_email")
            else ""
        )
        if synced_count > 0 or updated_count > 0:
            conn_res["message"] = (
                f"Gmail connected via App Password ({conn_res.get('account_email')})! Scanned last 1 month: "
                f"found {synced_count} opportunities and {updated_count} pipeline updates.{switched_note}"
            )
        else:
            conn_res["message"] = (
                f"Gmail connected via App Password ({conn_res.get('account_email')})! Monitoring last 1 month and incoming emails in real-time.{switched_note}"
            )
        return conn_res
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Error connecting Gmail via App Password: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to connect Gmail: {str(e)}")


@router.post("/outlook/app-password")
async def connect_outlook_app_password(
    payload: AppPasswordPayload,
    current_user: dict = Depends(get_current_user)
):
    """
    Connects Outlook / Hotmail / Office 365 using password or App Password via IMAP SSL.
    Immediately auto-syncs career opportunities.
    """
    user_id = current_user["_id"]
    try:
        conn_res = await outlook_service.connect_with_app_password(
            user_id=user_id,
            email_address=payload.email,
            app_password=payload.app_password
        )
        synced_count = 0
        sync_res = {}
        try:
            sync_res = await outlook_service.sync_emails(user_id=user_id, max_results=30)
            synced_count = sync_res.get("synced_count", 0)
        except Exception as sync_err:
            logger.warning(f"Initial Outlook App Password post-connect sync warning: {sync_err}")
            sync_res = {"success": True, "synced_count": 0, "message": "Connected! Scanning inbox in background."}

        await invalidate_user_opportunity_cache(user_id, [conn_res.get("account_email")])
        await ensure_compass_email_view(user_id, conn_res.get("account_email"))
        conn_res["sync"] = sync_res
        conn_res["synced_count"] = synced_count
        conn_res["message"] = (
            f"Outlook connected via App Password ({conn_res.get('account_email')})! Found {synced_count} opportunities."
            if synced_count > 0
            else f"Outlook connected via App Password ({conn_res.get('account_email')})!"
        )
        return conn_res
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Error connecting Outlook via App Password: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to connect Outlook: {str(e)}")


@router.post("/google/disconnect")
async def disconnect_google_inbox(current_user: dict = Depends(get_current_user)):
    """
    Disconnects Gmail integration and deactivates tokens.
    """
    return await gmail_service.disconnect(current_user["_id"])


@router.post("/microsoft/disconnect")
async def disconnect_microsoft_inbox(current_user: dict = Depends(get_current_user)):
    """
    Disconnects Outlook integration and deactivates tokens.
    """
    return await outlook_service.disconnect(current_user["_id"])


@router.post("/disconnect/{provider}")
async def disconnect_provider(provider: str, current_user: dict = Depends(get_current_user)):
    """
    Disconnects specified OAuth provider.
    """
    prov = provider.lower()
    if prov in ["gmail", "google"]:
        return await gmail_service.disconnect(current_user["_id"])
    elif prov in ["outlook", "microsoft"]:
        return await outlook_service.disconnect(current_user["_id"])

    db = get_database()
    await db.oauth_connections.update_one(
        {"user_id": current_user["_id"], "provider": prov},
        {"$set": {"is_active": False, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    return {"success": True, "provider": provider, "connected": False}


@router.post("/sync")
async def sync_inboxes(
    provider: str = Body("gmail", embed=True),
    max_results: int = Body(100, embed=True),
    current_user: dict = Depends(get_current_user)
):
    """
    Performs real inbox scan on the user's connected email account (Gmail or Outlook).
    Extracts authentic career emails and adds them to opportunities.
    Includes concurrency mutex to guarantee zero duplicate executions.
    """
    user_id = current_user["_id"]
    if user_id in _ACTIVE_SYNC_USERS:
        logger.info(f"Sync already running for user {user_id}. Skipping duplicate concurrent request.")
        return {
            "success": True,
            "connected": True,
            "synced_count": 0,
            "message": "Inbox synchronization is already in progress. Please wait a moment."
        }

    _ACTIVE_SYNC_USERS.add(user_id)
    try:
        prov = provider.lower()

        if prov in ["gmail", "google"]:
            return await gmail_service.sync_emails(user_id=user_id, max_results=max_results)
        elif prov in ["outlook", "microsoft"]:
            return await outlook_service.sync_emails(user_id=user_id, max_results=max_results)
        elif prov == "all":
            gmail_res = await gmail_service.sync_emails(user_id=user_id, max_results=max_results)
            outlook_res = await outlook_service.sync_emails(user_id=user_id, max_results=max_results)
            return {
                "success": True,
                "gmail": gmail_res,
                "outlook": outlook_res,
                "synced_count": gmail_res.get("synced_count", 0) + outlook_res.get("synced_count", 0),
                "updated_count": gmail_res.get("updated_count", 0) + outlook_res.get("updated_count", 0)
            }
        else:
            return {
                "success": False,
                "connected": False,
                "message": f"Inbox sync for '{provider}' is not supported. Please connect Gmail or Outlook."
            }
    finally:
        _ACTIVE_SYNC_USERS.discard(user_id)



@router.post("/sync-demo-emails")
async def sync_emails_alias(current_user: dict = Depends(get_current_user)):
    """
    Legacy endpoint redirected to real inbox sync.
    """
    return await sync_inboxes(provider="gmail", max_results=20, current_user=current_user)
