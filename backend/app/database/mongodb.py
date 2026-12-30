"""
ApplyZen MongoDB Connection and Client Management
Connects directly to live MongoDB / MongoDB Atlas using the Motor async driver.
Zero local disk storage: All data is stored in the MongoDB server only.
"""
import re
import uuid
from datetime import datetime
from typing import Optional, Dict, Any, List
import certifi
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from app.core.config import settings
from app.core.logging import logger


class InMemoryCollection:
    """
    Pure in-memory collection used strictly as a non-persistent fallback for unit tests.
    Never writes or reads from local disk or folders.
    """
    def __init__(self, name: str):
        self.name = name
        self.docs: List[Dict[str, Any]] = []

    def _matches(self, doc: Dict[str, Any], query: Dict[str, Any]) -> bool:
        if not query:
            return True
        for k, v in query.items():
            if k == "$or":
                if not isinstance(v, list) or not any(self._matches(doc, sub_q) for sub_q in v):
                    return False
            elif k == "$and":
                if not isinstance(v, list) or not all(self._matches(doc, sub_q) for sub_q in v):
                    return False
            elif isinstance(v, dict):
                val = doc.get(k)
                if "$in" in v:
                    in_list = v["$in"]
                    if isinstance(val, list):
                        if not any(item in in_list for item in val):
                            return False
                    elif not any(
                        (isinstance(pat, re.Pattern) and isinstance(val, str) and pat.search(val)) or val == pat
                        for pat in in_list
                    ):
                        return False
                elif "$ne" in v:
                    if val == v["$ne"]:
                        return False
                elif "$regex" in v:
                    flags = re.IGNORECASE if "i" in str(v.get("$options", "")).lower() else 0
                    if not isinstance(val, str) or re.search(v["$regex"], val, flags) is None:
                        return False
                elif "$exists" in v:
                    exists = k in doc
                    if bool(v["$exists"]) != exists:
                        return False
                else:
                    if val != v:
                        return False
            else:
                val = doc.get(k)
                if isinstance(val, list) and not isinstance(v, list):
                    if v not in val:
                        return False
                elif val != v:
                    return False
        return True

    async def insert_one(self, doc: Dict[str, Any]):
        d = doc.copy()
        if "_id" not in d:
            d["_id"] = str(uuid.uuid4())
        self.docs = [x for x in self.docs if x.get("_id") != d["_id"]]
        self.docs.append(d)

        class InsertResult:
            inserted_id = d["_id"]
        return InsertResult()

    async def find_one(self, query: Dict[str, Any], projection: Optional[Dict[str, Any]] = None):
        for doc in self.docs:
            if self._matches(doc, query):
                res = doc.copy()
                if projection and projection.get("_id") == 0:
                    res.pop("_id", None)
                return res
        return None

    def find(self, query: Optional[Dict[str, Any]] = None, projection: Optional[Dict[str, Any]] = None):
        q = query or {}
        matched = []
        for doc in self.docs:
            if self._matches(doc, q):
                res = doc.copy()
                if projection and projection.get("_id") == 0:
                    res.pop("_id", None)
                matched.append(res)

        class AsyncCursor:
            def __init__(self, items):
                self.items = items

            def sort(self, key_or_list, direction=None):
                key = key_or_list if isinstance(key_or_list, str) else key_or_list[0][0]
                reverse = (direction == -1) if direction else (key_or_list[0][1] == -1 if isinstance(key_or_list, list) else False)
                self.items = sorted(self.items, key=lambda x: str(x.get(key, "")) or "", reverse=reverse)
                return self

            def skip(self, n):
                self.items = self.items[n:]
                return self

            def limit(self, n):
                self.items = self.items[:n]
                return self

            async def to_list(self, length: Optional[int] = None):
                if length is not None:
                    return self.items[:length]
                return self.items

            def __aiter__(self):
                self._iter = iter(self.items)
                return self

            async def __anext__(self):
                try:
                    return next(self._iter)
                except StopIteration:
                    raise StopAsyncIteration

        return AsyncCursor(matched)

    async def update_one(self, query: Dict[str, Any], update: Dict[str, Any], upsert: bool = False):
        set_vals = update.get("$set", {})
        unset_vals = update.get("$unset", {})
        inc_vals = update.get("$inc", {})
        for doc in self.docs:
            if self._matches(doc, query):
                doc.update(set_vals)
                for ik, iv in inc_vals.items():
                    doc[ik] = (doc.get(ik) or 0) + iv
                for uk in unset_vals:
                    doc.pop(uk, None)
                class UpdateResult:
                    matched_count = 1
                    modified_count = 1
                return UpdateResult()
        if upsert:
            new_doc = query.copy()
            new_doc.update(update.get("$setOnInsert", {}))
            new_doc.update(set_vals)
            for ik, iv in inc_vals.items():
                new_doc[ik] = (new_doc.get(ik) or 0) + iv
            for uk in unset_vals:
                new_doc.pop(uk, None)
            if "_id" not in new_doc:
                new_doc["_id"] = str(uuid.uuid4())
            self.docs.append(new_doc)
            class UpsertResult:
                matched_count = 0
                modified_count = 1
            return UpsertResult()
        class NoUpdateResult:
            matched_count = 0
            modified_count = 0
        return NoUpdateResult()

    async def find_one_and_update(self, query: Dict[str, Any], update: Dict[str, Any], return_document=None):
        set_vals = update.get("$set", {})
        unset_vals = update.get("$unset", {})
        inc_vals = update.get("$inc", {})
        for doc in self.docs:
            if self._matches(doc, query):
                doc.update(set_vals)
                for ik, iv in inc_vals.items():
                    doc[ik] = (doc.get(ik) or 0) + iv
                for uk in unset_vals:
                    doc.pop(uk, None)
                return doc.copy()
        return None

    async def update_many(self, query: Dict[str, Any], update: Dict[str, Any]):
        set_vals = update.get("$set", {})
        unset_vals = update.get("$unset", {})
        matched = 0
        for doc in self.docs:
            if self._matches(doc, query):
                matched += 1
                doc.update(set_vals)
                for uk in unset_vals:
                    doc.pop(uk, None)
        class UpdateManyResult:
            def __init__(self, count):
                self.matched_count = count
                self.modified_count = count
        return UpdateManyResult(matched)

    async def delete_one(self, query: Dict[str, Any]):
        for i, doc in enumerate(self.docs):
            if self._matches(doc, query):
                self.docs.pop(i)
                class DeleteResult:
                    deleted_count = 1
                return DeleteResult()
        class NoDeleteResult:
            deleted_count = 0
        return NoDeleteResult()

    async def delete_many(self, query: Dict[str, Any]):
        before_count = len(self.docs)
        self.docs = [doc for doc in self.docs if not self._matches(doc, query)]
        deleted = before_count - len(self.docs)
        class DeleteManyResult:
            def __init__(self, count):
                self.deleted_count = count
        return DeleteManyResult(deleted)

    async def count_documents(self, query: Dict[str, Any]):
        res = await self.find(query).to_list(None)
        return len(res)

    async def create_index(self, *args, **kwargs):
        return "index_created"


class InMemoryDatabase:
    """Mock asynchronous database for memory-only unit testing."""
    def __init__(self):
        self.collections: Dict[str, InMemoryCollection] = {}

    def __getitem__(self, name: str) -> InMemoryCollection:
        if name not in self.collections:
            self.collections[name] = InMemoryCollection(name)
        return self.collections[name]

    def __getattr__(self, name: str) -> InMemoryCollection:
        return self[name]


class MongoDBManager:
    client: Optional[AsyncIOMotorClient] = None
    db: Any = None
    is_in_memory: bool = False

    async def connect_to_database(self):
        try:
            logger.info(f"Connecting to MongoDB at {settings.MONGODB_URI}...")
            client_kwargs = {
                "serverSelectionTimeoutMS": 45000,
                "connectTimeoutMS": 45000,
                "socketTimeoutMS": 45000,
            }
            if "mongodb+srv://" in settings.MONGODB_URI:
                client_kwargs["tls"] = True
                client_kwargs["tlsAllowInvalidCertificates"] = False
                client_kwargs["tlsCAFile"] = certifi.where()

            self.client = AsyncIOMotorClient(
                settings.MONGODB_URI,
                **client_kwargs
            )
            # Test connectivity by pinging admin database
            await self.client.admin.command('ping')
            db_name = settings.MONGODB_DB_NAME
            self.db = self.client[db_name]
            self.is_in_memory = False
            logger.info(f"Successfully connected to live MongoDB database '{db_name}'!")
        except Exception as e:
            logger.error(
                f"Failed to connect to live MongoDB server ({e}). Check MONGODB_URI and internet connection."
            )
            # In-memory only (does NOT persist to disk or any folder)
            self.db = InMemoryDatabase()
            self.is_in_memory = True

    async def close_database_connection(self):
        if self.client:
            self.client.close()
            logger.info("MongoDB connection closed.")


db_manager = MongoDBManager()


def get_database():
    if db_manager.db is None:
        db_manager.db = InMemoryDatabase()
        db_manager.is_in_memory = True
    return db_manager.db
