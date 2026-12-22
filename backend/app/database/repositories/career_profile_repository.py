"""
ApplyZen Career Profile Repository
"""
from typing import Optional, Dict, Any
import uuid
from datetime import datetime, timezone
from app.database.repositories.base_repository import BaseRepository


class CareerProfileRepository(BaseRepository):
    def __init__(self):
        super().__init__("career_profiles")

    async def get_by_user_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        return await self.get_one({"user_id": user_id})

    async def upsert_by_user_id(self, user_id: str, profile_data: Dict[str, Any]) -> Dict[str, Any]:
        # Single atomic round-trip instead of find -> update -> find (3x faster on Atlas!)
        now_iso = datetime.now(timezone.utc).isoformat()
        update_doc = {k: v for k, v in profile_data.items() if k not in {"_id", "id"}}
        update_doc["user_id"] = user_id
        update_doc["updated_at"] = now_iso

        # Prefer atomic find_one_and_update when available on real Motor collections
        if hasattr(self.collection, "find_one_and_update"):
            try:
                from pymongo import ReturnDocument
                doc = await self.collection.find_one_and_update(
                    {"user_id": user_id},
                    {
                        "$set": update_doc,
                        "$setOnInsert": {"_id": str(uuid.uuid4()), "created_at": now_iso}
                    },
                    upsert=True,
                    return_document=ReturnDocument.AFTER
                )
                if doc:
                    return doc
            except Exception:
                pass

        await self.collection.update_one(
            {"user_id": user_id},
            {
                "$set": update_doc,
                "$setOnInsert": {"_id": str(uuid.uuid4()), "created_at": now_iso}
            },
            upsert=True
        )
        return await self.get_by_user_id(user_id) or update_doc


career_profile_repo = CareerProfileRepository()
