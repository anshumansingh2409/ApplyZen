"""
ApplyZen Application Repository
"""
from typing import Optional, Dict, Any, List
from datetime import datetime, timezone
import re
from app.database.repositories.base_repository import BaseRepository
from app.core.constants import ApplicationStatus


class ApplicationRepository(BaseRepository):
    def __init__(self):
        super().__init__("applications")

    def _normalize_name(self, text: Optional[str]) -> str:
        if not text:
            return ""
        return re.sub(r"[^a-z0-9]", "", text.lower())

    async def list_by_user(
        self,
        user_id: str,
        email: Optional[str] = None,
        status: Optional[str] = None,
        limit: int = 150,
        connected_accounts: Optional[List[str]] = None
    ) -> List[Dict[str, Any]]:
        if connected_accounts is not None:
            norm_accounts = [str(a).strip().lower() for a in connected_accounts if a and str(a).strip()]
            if not norm_accounts:
                return []
            if len(norm_accounts) == 1:
                acc_filter: Any = {"$regex": f"^{re.escape(norm_accounts[0])}$", "$options": "i"}
            else:
                acc_filter = {"$in": [re.compile(f"^{re.escape(a)}$", re.IGNORECASE) for a in norm_accounts]}
            query: Dict[str, Any] = {"user_id": user_id, "connected_account": acc_filter}
            if status:
                query["status"] = status
            return await self.list(query, limit=limit, sort_by="updated_at", sort_dir=-1)

        user_clauses = [{"user_id": user_id}]
        if email:
            user_clauses.append({"user_email": email})

        if status:
            query = {"$and": [{"$or": user_clauses}, {"status": status}]}
        else:
            query = {"$or": user_clauses}

        return await self.list(query, limit=limit, sort_by="updated_at", sort_dir=-1)

    async def find_by_company(
        self,
        user_id: str,
        company: str,
        connected_account: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        target = self._normalize_name(company)
        if not target or target in {"company", "recruiter", "unknown", "verifiedcampusrecruiter"}:
            return None

        norm_accounts = [connected_account.strip().lower()] if connected_account else None
        candidates = await self.list_by_user(
            user_id=user_id,
            limit=200,
            connected_accounts=norm_accounts
        )
        for app in candidates:
            app_comp = self._normalize_name(app.get("company"))
            if not app_comp:
                continue
            if app_comp == target or (len(target) >= 4 and len(app_comp) >= 4 and (target in app_comp or app_comp in target)):
                return app
        return None

    async def find_by_message_id(
        self,
        user_id: str,
        provider_message_id: str,
        connected_account: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        if not provider_message_id:
            return None
        query: Dict[str, Any] = {
            "user_id": user_id,
            "$or": [
                {"provider_message_id": provider_message_id},
                {"routed_message_ids": provider_message_id}
            ]
        }
        if connected_account:
            norm = connected_account.strip().lower()
            query["connected_account"] = {"$regex": f"^{re.escape(norm)}$", "$options": "i"}
        return await self.get_one(query)

    async def get_by_opportunity(self, user_id: str, opportunity_id: str) -> Optional[Dict[str, Any]]:
        return await self.get_one({"user_id": user_id, "opportunity_id": opportunity_id})

    async def update_status(self, app_id: str, new_status: ApplicationStatus, timeline_title: str, timeline_desc: str) -> Optional[Dict[str, Any]]:
        app = await self.get_by_id(app_id)
        if not app:
            return None
        timeline = app.get("timeline", [])
        timeline.append({
            "title": timeline_title,
            "description": timeline_desc,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "status_tag": new_status.value if hasattr(new_status, "value") else str(new_status)
        })
        return await self.update(app_id, {
            "status": new_status.value if hasattr(new_status, "value") else str(new_status),
            "timeline": timeline,
            "updated_at": datetime.now(timezone.utc).isoformat()
        })

    async def add_ai_log(self, app_id: str, activity: str, agent_name: str, confidence: Optional[float] = None, details: Optional[Dict[str, Any]] = None):
        app = await self.get_by_id(app_id)
        if not app:
            return None
        ai_log = app.get("ai_activity_log", [])
        ai_log.append({
            "activity": activity,
            "agent_name": agent_name,
            "confidence": confidence,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "details": details or {}
        })
        return await self.update(app_id, {
            "ai_activity_log": ai_log,
            "updated_at": datetime.now(timezone.utc).isoformat()
        })


application_repo = ApplicationRepository()
