"""
ApplyZen Real Gmail Ingestion Service
Supports both:
1. Official Google OAuth 2.0 (Token / Code)
2. Direct Gmail App Password (IMAP SSL) for instant bypass of Google OAuth verification screens
Zero mock data — strictly real emails.
"""
import base64
import re
import uuid
import imaplib
import email as pyemail
from email.header import decode_header
import asyncio
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone, timedelta
import html as pyhtml
import httpx

from app.core.config import settings
from app.core.logging import logger
from app.database.mongodb import get_database
from app.ai.agents.orchestrator_agent import career_orchestrator
from app.ai.agents.opportunity_agent import opportunity_agent
from app.cache.redis import redis_manager
from app.services.inbox_state import (
    normalize_account_email,
    get_last_month_cutoff,
    get_mailbox_sync_cutoff,
    prepare_mailbox_connect_catchup,
    record_mailbox_synced,
    record_mailbox_disconnected,
    invalidate_user_opportunity_cache,
    backfill_application_accounts_from_opportunities,
)

# Legacy constant retained for compatibility with historical unit tests.
OCTOBER_CUTOFF_DATE = datetime(2026, 10, 1, 0, 0, 0, tzinfo=timezone.utc)
# Rolling sync window: detect opportunities from the last 1 month (30 days) on connect/sync.
SYNC_LOOKBACK_DAYS = 30


class GmailService:
    TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
    USERINFO_ENDPOINT = "https://www.googleapis.com/oauth2/v3/userinfo"
    GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me"

    def __init__(self):
        self._sync_locks: Dict[str, asyncio.Lock] = {}

    def _get_lock(self, user_id: str) -> asyncio.Lock:
        if user_id not in self._sync_locks:
            self._sync_locks[user_id] = asyncio.Lock()
        return self._sync_locks[user_id]

    async def connect_with_app_password(self, user_id: str, email_address: str, app_password: str) -> Dict[str, Any]:
        """
        Validates Gmail credentials via IMAP SSL and saves the connection.
        Requires a 16-character Google App Password (from myaccount.google.com/apppasswords).
        Does NOT require Google Cloud verification or test-user approvals!
        """
        clean_email = email_address.lower().strip()
        clean_pwd = app_password.replace(" ", "").strip()

        if not clean_email or "@" not in clean_email:
            raise ValueError("Please provide a valid Gmail address.")

        if len(clean_pwd) < 14:
            raise ValueError("Google App Passwords are 16 letters long. Please generate one at myaccount.google.com/apppasswords.")

        # Test IMAP connection synchronously in thread
        def verify_imap():
            try:
                mail = imaplib.IMAP4_SSL("imap.gmail.com", 993)
                mail.login(clean_email, clean_pwd)
                mail.logout()
                return True, None
            except Exception as e:
                err_msg = str(e)
                if "AuthenticationFailed" in err_msg or "credential" in err_msg.lower() or "application-specific" in err_msg.lower():
                    return False, "Invalid Gmail App Password. Make sure 2-Step Verification is ON and generate an App Password at myaccount.google.com/apppasswords."
                return False, f"IMAP connection failed: {err_msg}"

        success, err = await asyncio.to_thread(verify_imap)
        if not success:
            raise ValueError(err)

        db = get_database()
        now_iso = datetime.now(timezone.utc).isoformat()
        existing = await db.oauth_connections.find_one({"user_id": user_id, "provider": "gmail"})
        prev_email = normalize_account_email(existing.get("account_email") or existing.get("last_connected_email")) if existing else None
        switched_account = bool(prev_email and prev_email != clean_email)

        conn_data = {
            "user_id": user_id,
            "provider": "gmail",
            "auth_type": "app_password",
            "account_email": clean_email,
            "last_connected_email": clean_email,
            "account_name": clean_email.split("@")[0],
            "app_password": clean_pwd,
            "is_active": True,
            "needs_reconnect": False,
            "auth_error": None,
            "connected_at": now_iso,
            "last_synced": now_iso,
            "updated_at": now_iso
        }

        await db.oauth_connections.update_one(
            {"user_id": user_id, "provider": "gmail"},
            {
                "$set": conn_data,
                "$unset": {"access_token": "", "refresh_token": "", "token_expires_at": ""},
                "$setOnInsert": {"created_at": now_iso}
            },
            upsert=True
        )

        # Preserve catch-up checkpoint from any previous disconnect/last_synced of THIS account
        catchup_since = await prepare_mailbox_connect_catchup(user_id, clean_email, provider="gmail", default_days=SYNC_LOOKBACK_DAYS)
        # Backfill any legacy applications linked to this account's opportunities & clear caches
        await backfill_application_accounts_from_opportunities(user_id, clean_email)
        await invalidate_user_opportunity_cache(user_id, [prev_email, clean_email])

        logger.info(f"✅ [GmailService] Connected Gmail via App Password: {clean_email} (switched={switched_account}, catchup_since={catchup_since})")
        return {
            "success": True,
            "provider": "gmail",
            "auth_type": "app_password",
            "connected": True,
            "account_email": clean_email,
            "connected_at": now_iso,
            "switched_account": switched_account,
            "previous_email": prev_email,
            "catchup_since": catchup_since
        }

    async def connect_with_token(self, user_id: str, access_token: str, refresh_token: Optional[str] = None) -> Dict[str, Any]:
        """
        Validates Google access token, fetches profile email, and saves active OAuth connection in MongoDB.
        """
        clean_token = access_token.strip()
        headers = {"Authorization": f"Bearer {clean_token}"}

        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(self.USERINFO_ENDPOINT, headers=headers)
            if resp.status_code != 200:
                logger.error(f"Failed to verify Google access token: {resp.text}")
                raise ValueError("Invalid or expired Google access token. Please authenticate again.")
            userinfo = resp.json()

        email = (userinfo.get("email") or "").lower().strip()
        name = userinfo.get("name") or email.split("@")[0]
        if not email:
            raise ValueError("Google did not provide an email address for this connection.")

        db = get_database()
        now_iso = datetime.now(timezone.utc).isoformat()
        expires_at = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()

        existing = await db.oauth_connections.find_one({"user_id": user_id, "provider": "gmail"})
        prev_email = normalize_account_email(existing.get("account_email") or existing.get("last_connected_email")) if existing else None
        is_same_account = (prev_email == email)
        switched_account = bool(prev_email and prev_email != email)

        # CRITICAL: Never carry over the previous Gmail account's refresh_token onto a new account!
        effective_refresh = refresh_token or (existing.get("refresh_token") if (existing and is_same_account) else None)

        conn_data = {
            "user_id": user_id,
            "provider": "gmail",
            "auth_type": "oauth",
            "account_email": email,
            "last_connected_email": email,
            "account_name": name,
            "access_token": clean_token,
            "token_expires_at": expires_at,
            "is_active": True,
            "needs_reconnect": False,
            "auth_error": None,
            "connected_at": now_iso,
            "last_synced": now_iso,
            "updated_at": now_iso
        }
        unset_fields = {"app_password": ""}
        if effective_refresh:
            conn_data["refresh_token"] = effective_refresh
        else:
            unset_fields["refresh_token"] = ""

        await db.oauth_connections.update_one(
            {"user_id": user_id, "provider": "gmail"},
            {
                "$set": conn_data,
                "$unset": unset_fields,
                "$setOnInsert": {"created_at": now_iso}
            },
            upsert=True
        )

        # Preserve catch-up checkpoint from any previous disconnect/last_synced of THIS account
        catchup_since = await prepare_mailbox_connect_catchup(user_id, email, provider="gmail", default_days=SYNC_LOOKBACK_DAYS)
        # Backfill any legacy applications linked to this account's opportunities & clear caches
        await backfill_application_accounts_from_opportunities(user_id, email)
        await invalidate_user_opportunity_cache(user_id, [prev_email, email])

        logger.info(f"✅ [GmailService] Successfully connected real Gmail account via OAuth: {email} for user: {user_id} (switched={switched_account}, catchup_since={catchup_since})")
        return {
            "success": True,
            "provider": "gmail",
            "auth_type": "oauth",
            "connected": True,
            "account_email": email,
            "account_name": name,
            "connected_at": now_iso,
            "switched_account": switched_account,
            "previous_email": prev_email,
            "catchup_since": catchup_since
        }

    async def connect_with_code(self, user_id: str, code: str) -> Dict[str, Any]:
        """
        Exchanges Google authorization code for access_token and refresh_token, then stores connection.
        """
        if not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET:
            raise ValueError("GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing in backend/.env.")

        data = {
            "code": code.strip(),
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
            "redirect_uri": "postmessage",
            "grant_type": "authorization_code"
        }

        async with httpx.AsyncClient(timeout=15.0) as client:
            token_resp = await client.post(self.TOKEN_ENDPOINT, data=data)
            if token_resp.status_code != 200:
                logger.error(f"Google code exchange failed: {token_resp.text}")
                data["redirect_uri"] = settings.GOOGLE_REDIRECT_URI
                token_resp = await client.post(self.TOKEN_ENDPOINT, data=data)
                if token_resp.status_code != 200:
                    raise ValueError(f"Failed to exchange Google authorization code: {token_resp.text}")

            tokens = token_resp.json()

        access_token = tokens.get("access_token")
        refresh_token = tokens.get("refresh_token")
        if not access_token:
            raise ValueError("No access token returned by Google.")

        return await self.connect_with_token(user_id, access_token=access_token, refresh_token=refresh_token)

    async def disconnect(self, user_id: str) -> Dict[str, Any]:
        """
        Disconnects active Gmail credentials while safely preserving all
        account-scoped opportunities and application pipeline data so
        reconnecting the same Gmail restores everything as-is.
        """
        db = get_database()
        existing = await db.oauth_connections.find_one({"provider": "gmail", "user_id": user_id})
        prev_email = normalize_account_email(existing.get("account_email")) if existing else None
        now_iso = datetime.now(timezone.utc).isoformat()

        if existing:
            if prev_email:
                await record_mailbox_disconnected(user_id, prev_email, provider="gmail", disconnected_at_iso=now_iso)
            await db.oauth_connections.update_many(
                {"provider": "gmail", "user_id": user_id},
                {
                    "$set": {
                        "is_active": False,
                        "needs_reconnect": False,
                        "auth_error": None,
                        "last_connected_email": prev_email or existing.get("last_connected_email"),
                        "disconnected_at": now_iso,
                        "updated_at": now_iso
                    },
                    "$unset": {
                        "access_token": "",
                        "refresh_token": "",
                        "app_password": "",
                        "token_expires_at": ""
                    }
                }
            )

        await invalidate_user_opportunity_cache(user_id, [prev_email] if prev_email else None)
        logger.info(f"Disconnected Gmail ({prev_email}) for user {user_id}. Data preserved for future reconnect.")
        return {"success": True, "provider": "gmail", "connected": False, "previous_email": prev_email}

    async def get_valid_access_token(self, conn: dict, force_refresh: bool = False) -> Optional[str]:
        """
        Returns existing access token or refreshes it proactively before expiry when refresh_token is present.
        Returns None if expired and cannot be refreshed.
        """
        access_token = conn.get("access_token")
        refresh_token = conn.get("refresh_token")
        expires_at_str = conn.get("token_expires_at")

        is_expired = force_refresh
        if not is_expired and expires_at_str:
            try:
                exp_dt = datetime.fromisoformat(str(expires_at_str).replace("Z", "+00:00"))
                if exp_dt.tzinfo is None:
                    exp_dt = exp_dt.replace(tzinfo=timezone.utc)
                # Refresh 5 minutes early to ensure continuous zero-downtime syncing
                if datetime.now(timezone.utc) >= exp_dt - timedelta(minutes=5):
                    is_expired = True
            except Exception:
                pass

        if is_expired and refresh_token and settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET:
            try:
                data = {
                    "refresh_token": refresh_token,
                    "client_id": settings.GOOGLE_CLIENT_ID,
                    "client_secret": settings.GOOGLE_CLIENT_SECRET,
                    "grant_type": "refresh_token"
                }
                async with httpx.AsyncClient(timeout=15.0) as client:
                    resp = await client.post(self.TOKEN_ENDPOINT, data=data)
                    if resp.status_code == 200:
                        new_tokens = resp.json()
                        new_acc = new_tokens.get("access_token")
                        expires_in = int(new_tokens.get("expires_in", 3600))
                        new_exp = (datetime.now(timezone.utc) + timedelta(seconds=expires_in)).isoformat()
                        db = get_database()
                        update_fields = {
                            "access_token": new_acc,
                            "token_expires_at": new_exp,
                            "needs_reconnect": False,
                            "auth_error": None,
                            "updated_at": datetime.now(timezone.utc).isoformat()
                        }
                        if new_tokens.get("refresh_token"):
                            update_fields["refresh_token"] = new_tokens["refresh_token"]
                        await db.oauth_connections.update_one(
                            {"_id": conn["_id"]},
                            {"$set": update_fields}
                        )
                        logger.info(f"🔄 Refreshed Gmail OAuth token for {conn.get('account_email')}")
                        return new_acc
                    else:
                        logger.warning(f"[GmailService] Refresh token failed ({resp.status_code}): {resp.text}")
            except Exception as e:
                logger.error(f"Failed to refresh Google access token: {e}")

        if is_expired:
            return None
        return access_token

    def html_to_clean_text(self, html_content: str) -> str:
        """
        Converts rich HTML email bodies into beautifully structured plain text.
        Preserves line breaks, paragraphs, bullet points, and hyperlinks while
        decoding all HTML entities (&nbsp;, &ndash;, etc.).
        """
        if not html_content:
            return ""

        # 1. Strip script, style, and head blocks
        text = re.sub(r"<(style|script|head|title)[\s\S]*?</\1>", "", html_content, flags=re.IGNORECASE)

        # 2. Preserve hyperlinks cleanly: Text (URL) or URL
        def _link_repl(m):
            href = m.group(1).strip()
            anchor_text = re.sub(r"<[^>]+>", "", m.group(2)).strip()
            if not anchor_text or anchor_text.lower() in ["link", "here", "click here", "form", "google form", "apply", "register"]:
                return f" {href} "
            if href in anchor_text:
                return f" {href} "
            return f" {anchor_text} ({href}) "

        text = re.sub(r'<a\s+[^>]*href=["\'](https?://[^"\']+)["\'][^>]*>(.*?)</a>', _link_repl, text, flags=re.IGNORECASE)

        # 3. Convert line breaks and container tags to newlines
        text = re.sub(r"<(br|hr)\s*/?>", "\n", text, flags=re.IGNORECASE)
        text = re.sub(r"</?(p|div|tr|h1|h2|h3|h4|h5|h6|blockquote|section|article)[^>]*>", "\n", text, flags=re.IGNORECASE)

        # 4. Convert list items to bullet points on new lines
        text = re.sub(r"<li[^>]*>", "\n• ", text, flags=re.IGNORECASE)
        text = re.sub(r"</li>", "\n", text, flags=re.IGNORECASE)

        # 5. Convert table cells to clean separators
        text = re.sub(r"</?(td|th)[^>]*>", "  |  ", text, flags=re.IGNORECASE)

        # 6. Remove all remaining tags
        text = re.sub(r"<[^>]+>", "", text)

        # 7. Unescape all HTML entities (&nbsp; -> ' ', &ndash; -> '-', &amp; -> '&', etc.)
        text = pyhtml.unescape(text)
        text = text.replace('\xa0', ' ').replace('&nbsp;', ' ').replace('&ndash;', '-').replace('&mdash;', '—')

        # 8. Clean up line formatting: normalize spaces on lines, preserve paragraphs
        cleaned_lines = []
        for line in text.splitlines():
            l = line.strip()
            if l:
                l = re.sub(r"[ \t]+", " ", l)
                cleaned_lines.append(l)
            else:
                if cleaned_lines and cleaned_lines[-1] != "":
                    cleaned_lines.append("")

        return "\n".join(cleaned_lines).strip()

    def _decode_message_payload(self, payload: dict) -> str:
        """
        Decodes Gmail message payload into plain text while preserving structure and hyperlinks.
        Prefers rich HTML body converted cleanly to structured text to avoid duplication.
        """
        html_parts = []
        plain_parts = []
        stack = [payload]

        while stack:
            curr = stack.pop()
            mime = curr.get("mimeType", "").lower()
            body = curr.get("body", {})
            data_str = body.get("data")

            if data_str:
                try:
                    padded = data_str + "=" * (-len(data_str) % 4)
                    raw_bytes = base64.urlsafe_b64decode(padded)
                    decoded_text = raw_bytes.decode("utf-8", errors="replace")
                    if "html" in mime or "<html" in decoded_text.lower() or "<div" in decoded_text.lower():
                        clean = self.html_to_clean_text(decoded_text)
                        if clean.strip():
                            html_parts.append(clean.strip())
                    else:
                        clean_plain = pyhtml.unescape(decoded_text)
                        clean_plain = clean_plain.replace('\xa0', ' ').replace('&nbsp;', ' ').replace('&ndash;', '-')
                        if clean_plain.strip():
                            plain_parts.append(clean_plain.strip())
                except Exception as e:
                    logger.debug(f"Error decoding body part: {e}")

            for part in curr.get("parts", []):
                stack.append(part)

        if html_parts:
            return "\n\n".join(html_parts).strip()
        return "\n\n".join(plain_parts).strip()

    def _is_career_relevant(self, subject: str, body: str, from_addr: str = "") -> bool:
        """
        Evaluates whether an email is a genuine career or campus recruitment opportunity
        using the centralized OpportunityAgent classifier.
        Strictly excludes non-career mail, promotional spam, OTPs, student surveys, etc.
        """
        is_opp, _ = opportunity_agent.is_career_opportunity(text=body, subject=subject, from_addr=from_addr)
        return is_opp

    def _decode_imap_header(self, raw_header: str) -> str:
        """Decodes MIME encoded header strings."""
        if not raw_header:
            return ""
        decoded_parts = decode_header(raw_header)
        result = []
        for content, encoding in decoded_parts:
            if isinstance(content, bytes):
                try:
                    result.append(content.decode(encoding or "utf-8", errors="replace"))
                except Exception:
                    result.append(content.decode("utf-8", errors="replace"))
            else:
                result.append(str(content))
        return "".join(result)

    async def _sync_emails_imap(self, user_id: str, conn: dict, max_results: int = 20) -> Dict[str, Any]:
        """
        Scans real Gmail inbox using IMAP SSL with fast header-first incremental sync.
        Looks back over the last 1 month (30 days) and scopes ingestion strictly to `account_email`.
        """
        email_addr = normalize_account_email(conn.get("account_email")) or conn.get("account_email")
        pwd = conn.get("app_password")
        db = get_database()
        cutoff_dt = await get_mailbox_sync_cutoff(user_id, email_addr, provider="gmail", default_days=SYNC_LOOKBACK_DAYS)
        imap_since_str = (cutoff_dt - timedelta(days=1)).strftime("%d-%b-%Y")

        def fetch_unseen_messages_via_imap():
            try:
                mail = imaplib.IMAP4_SSL("imap.gmail.com", 993, timeout=15)
                mail.login(email_addr, pwd)
                mail.select("INBOX", readonly=True)

                # Search strictly for emails received in the last 1 month (30 days)
                status, data = mail.uid('search', None, f'(SINCE "{imap_since_str}")')
                if status != 'OK' or not data or not data[0]:
                    # Fallback to ALL if server doesn't support SINCE filter
                    status, data = mail.uid('search', None, 'ALL')
                if status != 'OK' or not data or not data[0]:
                    mail.close()
                    mail.logout()
                    return []

                uid_list = data[0].split()
                # Check recent messages (full slice for initial 1-month scan, fast slice for 10s poll)
                fetch_limit = max(max_results, 300) if max_results >= 100 else max(max_results, 50)
                recent_uids = uid_list[-fetch_limit:] if len(uid_list) > fetch_limit else uid_list
                recent_uids.reverse()  # newest first

                fetched_headers = []
                for uid_bytes in recent_uids:
                    uid_str = uid_bytes.decode()
                    # 1. Fetch only light headers first (takes ~5ms per message)
                    h_status, h_data = mail.uid('fetch', uid_bytes, '(BODY.PEEK[HEADER.FIELDS (MESSAGE-ID SUBJECT FROM DATE)])')
                    if h_status == 'OK' and h_data and h_data[0]:
                        raw_header_bytes = h_data[0][1]
                        parsed_hdr = pyemail.message_from_bytes(raw_header_bytes)
                        msg_id = (parsed_hdr.get("Message-ID") or f"imap_uid_{uid_str}").strip().strip("<>")

                        # Strict Date check: Must be within the last 1 month (30 days)
                        date_str = parsed_hdr.get("Date")
                        if date_str:
                            try:
                                dt = pyemail.utils.parsedate_to_datetime(date_str)
                                if dt and dt.astimezone(timezone.utc) < cutoff_dt:
                                    continue
                            except Exception:
                                pass

                        fetched_headers.append((uid_bytes, msg_id, raw_header_bytes))

                mail.close()
                mail.logout()
                return fetched_headers
            except Exception as e:
                logger.error(f"[IMAP] Error fetching email headers: {e}")
                return []

        header_items = await asyncio.to_thread(fetch_unseen_messages_via_imap)
        logger.info(f"[GmailService-IMAP] Checked {len(header_items)} recent headers (last {SYNC_LOOKBACK_DAYS}d) for {email_addr}")

        # Filter out already ingested messages for THIS specific Gmail account
        needed_uids = []
        for uid_bytes, msg_id, raw_header_bytes in header_items:
            already = await db.ingested_emails.find_one({
                "user_id": user_id,
                "connected_account": email_addr,
                "$or": [
                    {"message_id": msg_id},
                    {"message_id": f"imap_{uid_bytes.decode()}"}
                ]
            })
            if not already:
                needed_uids.append((uid_bytes, msg_id))

        scanned_count = 0
        synced_count = 0
        updated_count = 0

        if needed_uids:
            logger.info(f"[GmailService-IMAP] Downloading {len(needed_uids)} new unseen messages for {email_addr}...")

            def download_full_bodies(uids_to_fetch):
                results = []
                try:
                    mail = imaplib.IMAP4_SSL("imap.gmail.com", 993, timeout=15)
                    mail.login(email_addr, pwd)
                    mail.select("INBOX", readonly=True)

                    for u_bytes, m_id in uids_to_fetch:
                        f_status, f_data = mail.uid('fetch', u_bytes, '(RFC822)')
                        if f_status == 'OK' and f_data and f_data[0]:
                            results.append((m_id, f_data[0][1]))

                    mail.close()
                    mail.logout()
                except Exception as ex:
                    logger.error(f"[IMAP] Error downloading full bodies: {ex}")
                return results

            downloaded_items = await asyncio.to_thread(download_full_bodies, needed_uids)

            for msg_id, raw_bytes in downloaded_items:
                try:
                    # Pre-claim message ingestion strictly scoped to this connected account
                    try:
                        await db.ingested_emails.insert_one({
                            "user_id": user_id,
                            "connected_account": email_addr,
                            "provider": "gmail",
                            "message_id": msg_id,
                            "status": "processing",
                            "is_opportunity": False,
                            "ingested_at": datetime.now(timezone.utc).isoformat()
                        })
                    except Exception:
                        continue

                    msg = pyemail.message_from_bytes(raw_bytes)
                    scanned_count += 1

                    subject = self._decode_imap_header(msg.get("Subject", "Career Opportunity"))
                    from_header = self._decode_imap_header(msg.get("From", "recruiter@company.com"))
                    date_header = msg.get("Date", datetime.now(timezone.utc).isoformat())

                    # Parse true email arrival time (never fabricate current sync time)
                    parsed_dt = None
                    received_at_iso = None
                    try:
                        if date_header:
                            parsed_dt = pyemail.utils.parsedate_to_datetime(date_header)
                            received_at_iso = parsed_dt.astimezone(timezone.utc).isoformat()
                    except Exception:
                        received_at_iso = None

                    # Strict Date filter: Only emails within last 1 month (30 days)
                    if parsed_dt and parsed_dt.astimezone(timezone.utc) < cutoff_dt:
                        logger.info(f"[GmailService-IMAP] Skipping email older than {SYNC_LOOKBACK_DAYS} days: {date_header}")
                        await db.ingested_emails.update_one(
                            {"user_id": user_id, "connected_account": email_addr, "message_id": msg_id},
                            {"$set": {
                                "subject": subject,
                                "from": from_header,
                                "is_opportunity": False,
                                "status": "ignored_before_1month_cutoff",
                                "reason": "before_1month_cutoff"
                            }}
                        )
                        continue

                    # Extract text body and capture original PDF attachment if present
                    body_parts = []
                    pdf_attachment = None
                    if msg.is_multipart():
                        for part in msg.walk():
                            content_type = part.get_content_type()
                            content_disp = str(part.get("Content-Disposition") or "")
                            part_filename = part.get_filename()
                            if (
                                pdf_attachment is None
                                and (
                                    content_type == "application/pdf"
                                    or (part_filename and part_filename.lower().endswith(".pdf"))
                                )
                            ):
                                raw_att = part.get_payload(decode=True)
                                if raw_att and len(raw_att) <= 10 * 1024 * 1024:
                                    pdf_attachment = {
                                        "file_name": part_filename or "Job_Description.pdf",
                                        "content": raw_att,
                                        "content_type": "application/pdf",
                                    }
                            if "attachment" not in content_disp.lower():
                                payload = part.get_payload(decode=True)
                                if payload:
                                    text_chunk = payload.decode(part.get_content_charset() or "utf-8", errors="replace")
                                    if content_type == "text/html":
                                        clean_chunk = self.html_to_clean_text(text_chunk)
                                        body_parts.append(clean_chunk)
                                    elif content_type.startswith("text/"):
                                        body_parts.append(pyhtml.unescape(text_chunk))
                    else:
                        payload = msg.get_payload(decode=True)
                        if payload:
                            raw_decoded = payload.decode(msg.get_content_charset() or "utf-8", errors="replace")
                            if "html" in msg.get_content_type().lower():
                                body_parts.append(self.html_to_clean_text(raw_decoded))
                            else:
                                body_parts.append(pyhtml.unescape(raw_decoded))

                    body_text = "\n\n".join(body_parts).strip()

                    # Route Admit Cards / Assessment Links / Interviews / Lifecycle Updates to Pipeline
                    routed = await career_orchestrator.route_pipeline_email(
                        user_id=user_id,
                        subject=subject,
                        body=body_text,
                        source_email=from_header,
                        provider_message_id=msg_id,
                        email_received_at=received_at_iso,
                        connected_account=email_addr,
                        provider="gmail"
                    )
                    if routed:
                        await db.ingested_emails.update_one(
                            {"user_id": user_id, "connected_account": email_addr, "message_id": msg_id},
                            {"$set": {
                                "subject": subject,
                                "from": from_header,
                                "is_opportunity": False,
                                "is_admit_card": bool(routed.get("is_admit_card")),
                                "is_interview": bool(routed.get("is_interview")),
                                "status": routed.get("status", "pipeline_updated"),
                                "application_id": routed.get("application_id"),
                                "completed_at": datetime.now(timezone.utc).isoformat()
                            }}
                        )
                        if routed.get("status") != "duplicate_skipped":
                            updated_count += 1
                        continue

                    # Strict opportunity relevance check
                    if not self._is_career_relevant(subject, body_text, from_header):
                        await db.ingested_emails.update_one(
                            {"user_id": user_id, "connected_account": email_addr, "message_id": msg_id},
                            {"$set": {
                                "subject": subject,
                                "from": from_header,
                                "is_opportunity": False,
                                "status": "ignored_non_career"
                            }}
                        )
                        continue

                    full_email_text = f"Subject: {subject}\nFrom: {from_header}\nDate: {date_header}\n\n{body_text}"
                    process_res = await career_orchestrator.process_email_opportunity(
                        user_id=user_id,
                        email_content=full_email_text,
                        source_email=from_header,
                        provider_message_id=msg_id,
                        email_received_at=received_at_iso,
                        connected_account=email_addr,
                        provider="gmail"
                    )

                    opp_id_created = process_res.get("opportunity_id")
                    if pdf_attachment and opp_id_created:
                        try:
                            import re as _re
                            from bson import Binary as _Binary
                            safe_pdf_name = _re.sub(r"[^a-zA-Z0-9_.-]", "_", pdf_attachment["file_name"])
                            raw_pdf = pdf_attachment["content"]
                            is_mem = db.opportunity_files.__class__.__name__ == "InMemoryCollection"
                            await db.opportunity_files.update_one(
                                {"opportunity_id": opp_id_created},
                                {
                                    "$set": {
                                        "opportunity_id": opp_id_created,
                                        "user_id": user_id,
                                        "file_name": safe_pdf_name,
                                        "content_type": "application/pdf",
                                        "file_size": len(raw_pdf),
                                        "content": raw_pdf if is_mem else _Binary(raw_pdf),
                                        "updated_at": datetime.now(timezone.utc).isoformat(),
                                    }
                                },
                                upsert=True,
                            )
                            await db.opportunities.update_one(
                                {"_id": opp_id_created},
                                {
                                    "$set": {
                                        "has_jd_file": True,
                                        "jd_attachment_filename": safe_pdf_name,
                                        "jd_file_url": f"/api/v1/opportunities/{opp_id_created}/jd-file",
                                    }
                                },
                            )
                        except Exception as att_err:
                            logger.warning(f"[GmailService-IMAP] Failed saving JD PDF attachment: {att_err}")

                    await db.ingested_emails.update_one(
                        {"user_id": user_id, "connected_account": email_addr, "message_id": msg_id},
                        {"$set": {
                            "subject": subject,
                            "from": from_header,
                            "is_opportunity": True,
                            "status": "completed",
                            "opportunity_id": opp_id_created,
                            "completed_at": datetime.now(timezone.utc).isoformat()
                        }}
                    )

                    if process_res.get("status") != "duplicate_skipped":
                        synced_count += 1

                except Exception as e:
                    logger.error(f"[GmailService-IMAP] Error parsing message {msg_id}: {e}")
                    await db.ingested_emails.delete_one({
                        "user_id": user_id,
                        "connected_account": email_addr,
                        "message_id": msg_id,
                        "status": "processing"
                    })
        now_iso = datetime.now(timezone.utc).isoformat()
        await db.oauth_connections.update_one(
            {"_id": conn["_id"]},
            {"$set": {"last_synced": now_iso}}
        )
        await record_mailbox_synced(user_id, email_addr, provider="gmail", synced_at_iso=now_iso)
        # Invalidate Redis opportunities cache for real-time display
        await invalidate_user_opportunity_cache(user_id, [email_addr])

        msg_text = (
            f"Scanned {scanned_count} recent emails from {email_addr} (last 30 days). Added {synced_count} opportunities, {updated_count} pipeline updates!"
            if (synced_count > 0 or updated_count > 0)
            else f"Scanned {scanned_count} recent emails from {email_addr} (last 30 days). No new career opportunities detected."
        )

        return {
            "success": True,
            "connected": True,
            "provider": "gmail",
            "auth_type": "app_password",
            "account_email": email_addr,
            "scanned_count": scanned_count,
            "synced_count": synced_count,
            "updated_count": updated_count,
            "last_synced": now_iso,
            "message": msg_text
        }

    async def sync_emails(self, user_id: str, max_results: int = 30, query: Optional[str] = None) -> Dict[str, Any]:
        """
        Queries user's real connected Gmail inbox (either via IMAP App Password or OAuth REST API).
        Uses a per-user async lock to prevent duplicate overlapping syncs.
        """
        lock = self._get_lock(user_id)
        if lock.locked():
            return {
                "success": True,
                "connected": True,
                "provider": "gmail",
                "synced_count": 0,
                "scanned_count": 0,
                "message": "Gmail sync already in progress."
            }

        async with lock:
            return await self._sync_emails_locked(user_id=user_id, max_results=max_results, query=query)

    async def _mark_needs_reconnect(self, db, conn_id: Any, reason: str):
        try:
            await db.oauth_connections.update_one(
                {"_id": conn_id},
                {"$set": {
                    "needs_reconnect": True,
                    "auth_error": reason,
                    "updated_at": datetime.now(timezone.utc).isoformat()
                }}
            )
        except Exception as e:
            logger.warning(f"[GmailService] Could not flag needs_reconnect: {e}")

    async def _sync_emails_locked(self, user_id: str, max_results: int = 30, query: Optional[str] = None) -> Dict[str, Any]:
        db = get_database()
        conn = await db.oauth_connections.find_one({"user_id": user_id, "provider": "gmail", "is_active": True})
        if not conn:
            return {
                "success": False,
                "connected": False,
                "message": "No active Gmail account connected. Please connect your Gmail inbox first."
            }

        # If connected via App Password, run IMAP sync
        if conn.get("auth_type") == "app_password":
            return await self._sync_emails_imap(user_id=user_id, conn=conn, max_results=max(max_results, 60))

        # Otherwise OAuth REST API
        access_token = await self.get_valid_access_token(conn)
        if not access_token:
            err_msg = "Gmail session expired. Please reconnect your Gmail account to resume automatic email sync."
            await self._mark_needs_reconnect(db, conn["_id"], err_msg)
            return {
                "success": False,
                "connected": False,
                "needs_reconnect": True,
                "account_email": conn.get("account_email"),
                "message": err_msg
            }

        account_email = normalize_account_email(conn.get("account_email")) or conn.get("account_email")
        headers = {"Authorization": f"Bearer {access_token}"}
        # Strictly fetch ONLY Inbox emails (exclude All Mail archives, Promotions, Social, Spam, Trash, Sent)
        cutoff_dt = await get_mailbox_sync_cutoff(user_id, account_email, provider="gmail", default_days=SYNC_LOOKBACK_DAYS)
        after_str = (cutoff_dt - timedelta(days=1)).strftime("%Y/%m/%d")
        inbox_career_query = f'in:inbox -category:promotions -category:social -in:spam -in:trash after:{after_str}'
        final_query = query if query else inbox_career_query
        target_total = min(max(max_results, 100), 600)
        is_full_catchup = max_results >= 100

        messages_list = []
        async with httpx.AsyncClient(timeout=20.0) as client:
            try:
                list_url = f"{self.GMAIL_API_BASE}/messages"
                page_token = None
                while len(messages_list) < target_total:
                    page_size = min(100, target_total - len(messages_list))
                    params = {"maxResults": page_size, "q": final_query}
                    if page_token:
                        params["pageToken"] = page_token

                    resp = await client.get(list_url, headers=headers, params=params)
                    if resp.status_code in [401, 403] and conn.get("refresh_token"):
                        # Force refresh once if access token was revoked/expired early
                        new_tok = await self.get_valid_access_token(conn, force_refresh=True)
                        if new_tok:
                            access_token = new_tok
                            headers = {"Authorization": f"Bearer {access_token}"}
                            resp = await client.get(list_url, headers=headers, params=params)

                    if resp.status_code == 200:
                        data = resp.json()
                        batch = data.get("messages", [])
                        messages_list.extend(batch)
                        page_token = data.get("nextPageToken")
                        if not page_token or not batch:
                            break
                    elif resp.status_code in [401, 403]:
                        err_msg = "Google permission expired or revoked. Please reconnect your Gmail account."
                        await self._mark_needs_reconnect(db, conn["_id"], err_msg)
                        return {
                            "success": False,
                            "connected": False,
                            "needs_reconnect": True,
                            "account_email": account_email,
                            "message": err_msg
                        }
                    else:
                        return {
                            "success": False,
                            "connected": True,
                            "message": f"Gmail API error ({resp.status_code}). Please try again."
                        }
            except Exception as e:
                return {"success": False, "connected": True, "message": f"Network error communicating with Gmail: {e}"}

        scanned_count = 0
        synced_count = 0
        updated_count = 0
        consecutive_seen = 0

        async with httpx.AsyncClient(timeout=20.0) as client:
            for stub in messages_list:
                msg_id = stub.get("id")
                if not msg_id:
                    continue

                already_ingested = await db.ingested_emails.find_one({
                    "user_id": user_id,
                    "connected_account": account_email,
                    "message_id": msg_id
                })
                if already_ingested:
                    consecutive_seen += 1
                    # For quick 10s background polls, stop early once hitting already-seen messages.
                    # For full 1-month catch-up scans (max_results >= 100), check all pages within window!
                    if not is_full_catchup and consecutive_seen >= 30 and scanned_count == 0:
                        break
                    continue
                consecutive_seen = 0

                try:
                    # Pre-claim message ingestion strictly scoped to this connected account
                    await db.ingested_emails.insert_one({
                        "user_id": user_id,
                        "connected_account": account_email,
                        "provider": "gmail",
                        "message_id": msg_id,
                        "status": "processing",
                        "is_opportunity": False,
                        "ingested_at": datetime.now(timezone.utc).isoformat()
                    })
                except Exception:
                    continue

                try:
                    msg_url = f"{self.GMAIL_API_BASE}/messages/{msg_id}?format=full"
                    m_resp = await client.get(msg_url, headers=headers)
                    if m_resp.status_code != 200:
                        await db.ingested_emails.delete_one({
                            "user_id": user_id,
                            "connected_account": account_email,
                            "message_id": msg_id,
                            "status": "processing"
                        })
                        continue

                    msg_data = m_resp.json()
                    scanned_count += 1

                    # Hard guard: ensure message truly belongs to INBOX (not archived / All Mail / Sent / Spam / Trash)
                    msg_labels = msg_data.get("labelIds") or []
                    if msg_labels and (
                        "INBOX" not in msg_labels
                        or "SPAM" in msg_labels
                        or "TRASH" in msg_labels
                        or "CATEGORY_PROMOTIONS" in msg_labels
                        or "CATEGORY_SOCIAL" in msg_labels
                    ):
                        await db.ingested_emails.update_one(
                            {"user_id": user_id, "connected_account": account_email, "message_id": msg_id},
                            {"$set": {
                                "is_opportunity": False,
                                "status": "ignored_not_in_inbox"
                            }}
                        )
                        continue

                    headers_list = msg_data.get("payload", {}).get("headers", [])
                    subject = next((h["value"] for h in headers_list if h["name"].lower() == "subject"), "Career Opportunity")
                    from_header = next((h["value"] for h in headers_list if h["name"].lower() == "from"), "recruiter@company.com")
                    date_header = next((h["value"] for h in headers_list if h["name"].lower() == "date"), datetime.now(timezone.utc).isoformat())

                    # Extract actual email arrival timestamp from Gmail internalDate
                    internal_date_ms = msg_data.get("internalDate")
                    received_at_iso = None
                    received_dt = None
                    if internal_date_ms:
                        try:
                            received_dt = datetime.fromtimestamp(int(internal_date_ms) / 1000.0, tz=timezone.utc)
                            received_at_iso = received_dt.isoformat()
                        except Exception:
                            pass
                    if not received_at_iso:
                        try:
                            if date_header:
                                parsed_date = pyemail.utils.parsedate_to_datetime(date_header)
                                received_dt = parsed_date.astimezone(timezone.utc)
                                received_at_iso = received_dt.isoformat()
                        except Exception:
                            received_at_iso = None

                    # Strict Date filter: Only process emails received within the last 1 month (30 days)
                    if received_dt and received_dt < cutoff_dt:
                        logger.info(f"[GmailService-OAuth] Skipping email older than {SYNC_LOOKBACK_DAYS} days: {received_dt.isoformat()}")
                        await db.ingested_emails.update_one(
                            {"user_id": user_id, "connected_account": account_email, "message_id": msg_id},
                            {"$set": {
                                "subject": subject,
                                "from": from_header,
                                "is_opportunity": False,
                                "status": "ignored_before_1month_cutoff",
                                "reason": "before_1month_cutoff"
                            }}
                        )
                        continue

                    body_text = self._decode_message_payload(msg_data.get("payload", {}))
                    if not body_text:
                        body_text = msg_data.get("snippet", "")

                    # Route Admit Cards / Assessment Links / Interviews / Lifecycle Updates to Application Pipeline
                    routed = await career_orchestrator.route_pipeline_email(
                        user_id=user_id,
                        subject=subject,
                        body=body_text,
                        source_email=from_header,
                        provider_message_id=msg_id,
                        email_received_at=received_at_iso,
                        connected_account=account_email,
                        provider="gmail"
                    )
                    if routed:
                        await db.ingested_emails.update_one(
                            {"user_id": user_id, "connected_account": account_email, "message_id": msg_id},
                            {"$set": {
                                "subject": subject,
                                "from": from_header,
                                "is_opportunity": False,
                                "is_admit_card": bool(routed.get("is_admit_card")),
                                "is_interview": bool(routed.get("is_interview")),
                                "status": routed.get("status", "pipeline_updated"),
                                "application_id": routed.get("application_id"),
                                "completed_at": datetime.now(timezone.utc).isoformat()
                            }}
                        )
                        if routed.get("status") != "duplicate_skipped":
                            updated_count += 1
                        continue

                    if not self._is_career_relevant(subject, body_text, from_header):
                        await db.ingested_emails.update_one(
                            {"user_id": user_id, "connected_account": account_email, "message_id": msg_id},
                            {"$set": {
                                "subject": subject,
                                "from": from_header,
                                "is_opportunity": False,
                                "status": "ignored_non_career"
                            }}
                        )
                        continue

                    full_email_text = f"Subject: {subject}\nFrom: {from_header}\nDate: {date_header}\n\n{body_text}"
                    process_res = await career_orchestrator.process_email_opportunity(
                        user_id=user_id,
                        email_content=full_email_text,
                        source_email=from_header,
                        provider_message_id=msg_id,
                        email_received_at=received_at_iso,
                        connected_account=account_email,
                        provider="gmail"
                    )

                    await db.ingested_emails.update_one(
                        {"user_id": user_id, "connected_account": account_email, "message_id": msg_id},
                        {"$set": {
                            "subject": subject,
                            "from": from_header,
                            "is_opportunity": True,
                            "status": "completed",
                            "opportunity_id": process_res.get("opportunity_id"),
                            "completed_at": datetime.now(timezone.utc).isoformat()
                        }}
                    )

                    if process_res.get("status") != "duplicate_skipped":
                        synced_count += 1
                except Exception as e:
                    logger.error(f"Error processing Gmail message {msg_id}: {e}")
                    await db.ingested_emails.delete_one({
                        "user_id": user_id,
                        "connected_account": account_email,
                        "message_id": msg_id,
                        "status": "processing"
                    })

        now_iso = datetime.now(timezone.utc).isoformat()
        await db.oauth_connections.update_one(
            {"_id": conn["_id"]},
            {"$set": {"last_synced": now_iso, "needs_reconnect": False, "auth_error": None}}
        )
        await record_mailbox_synced(user_id, account_email, provider="gmail", synced_at_iso=now_iso)
        # Invalidate Redis opportunities cache for real-time display
        await invalidate_user_opportunity_cache(user_id, [account_email])

        msg_text = (
            f"Successfully scanned {scanned_count} emails from {account_email} (last 30 days). Added {synced_count} opportunities, {updated_count} pipeline updates!"
            if (synced_count > 0 or updated_count > 0)
            else f"Scanned {scanned_count} recent emails from {account_email} (last 30 days). No new career opportunities found."
        )

        return {
            "success": True,
            "connected": True,
            "provider": "gmail",
            "account_email": account_email,
            "scanned_count": scanned_count,
            "synced_count": synced_count,
            "updated_count": updated_count,
            "last_synced": now_iso,
            "message": msg_text
        }


gmail_service = GmailService()
