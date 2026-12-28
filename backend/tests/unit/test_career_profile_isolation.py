"""
Tests verifying per-email Career Profile isolation:
- New accounts (local signup, Google OAuth) start with an empty profile.
- Once saved, logging back in with that email returns the exact saved details.
- Different emails never share or leak profile data.
"""
import pytest
from unittest.mock import patch, AsyncMock, MagicMock
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.database.repositories.user_repository import user_repo
from app.database.repositories.career_profile_repository import career_profile_repo
from app.cache.redis import redis_manager


def _assert_profile_is_empty(profile: dict):
    assert not profile.get("full_name")
    assert not profile.get("first_name")
    assert not profile.get("last_name")
    assert not profile.get("phone")
    assert not profile.get("dob")
    assert not profile.get("gender")
    assert not profile.get("nationality")
    assert not profile.get("bio")
    assert not profile.get("street_address")
    assert not profile.get("city")
    assert not profile.get("state")
    assert not profile.get("postal_code")
    assert not profile.get("country")
    assert not profile.get("linkedin_url")
    assert not profile.get("github_url")
    assert not profile.get("portfolio_url")
    assert not profile.get("leetcode_url")
    assert not profile.get("avatar_url")
    assert profile.get("education") == []
    assert profile.get("skills") == []
    assert profile.get("languages") == []
    assert profile.get("projects") == []
    assert profile.get("experience") == []
    assert profile.get("certifications") == []
    assert not (profile.get("work_authorization") or {}).get("visa_status")
    assert not (profile.get("work_authorization") or {}).get("expected_ctc")
    assert (profile.get("work_authorization") or {}).get("notice_period_days") is None
    assert not (profile.get("eeo_disclosures") or {}).get("veteran_status")
    assert not (profile.get("eeo_disclosures") or {}).get("disability_status")
    assert not (profile.get("eeo_disclosures") or {}).get("ethnicity")
    assert (profile.get("preferences") or {}).get("desired_roles") == []
    assert (profile.get("preferences") or {}).get("preferred_locations") == []


async def _cleanup_email(email: str):
    existing = await user_repo.get_by_email(email)
    if existing:
        uid = existing["_id"]
        await career_profile_repo.collection.delete_many({"user_id": uid})
        await redis_manager.delete(f"profile:user:{uid}")
        await redis_manager.delete(f"user:session:{uid}")
        await user_repo.delete(uid)


async def _signup_and_get_token(ac: AsyncClient, email: str, password: str, full_name: str) -> str:
    res = await ac.post("/api/v1/auth/signup", json={
        "email": email,
        "password": password,
        "full_name": full_name,
    })
    assert res.status_code == 200
    data = res.json()
    if data.get("status") == "pending_verification":
        user = await user_repo.get_by_email(email)
        assert user is not None
        verify_res = await ac.post("/api/v1/auth/verify-email", json={
            "email": email,
            "otp": user["verification_otp"],
        })
        assert verify_res.status_code == 200
        return verify_res.json()["access_token"]
    return data["access_token"]


@pytest.mark.asyncio
async def test_new_email_profile_empty_and_persists_per_email():
    email_a = "isolated_a@applyzen-test.com"
    email_b = "isolated_b@applyzen-test.com"
    password = "StrongPassword123!"

    await _cleanup_email(email_a)
    await _cleanup_email(email_b)

    transport = ASGITransport(app=app)
    try:
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            # 1. User A signs up -> profile MUST be completely empty (with ONLY User A's email)
            token_a = await _signup_and_get_token(ac, email_a, password, "Alice Example")
            prof_a_initial = await ac.get("/api/v1/career-profile", headers={"Authorization": f"Bearer {token_a}"})
            assert prof_a_initial.status_code == 200
            assert prof_a_initial.json()["email"] == email_a
            _assert_profile_is_empty(prof_a_initial.json())

            # 2. User A fills and saves their profile details (spoofed email MUST be ignored)
            payload_a = {
                "email": "wrong@other.com",
                "first_name": "Alice",
                "last_name": "Example",
                "full_name": "Alice Example",
                "phone": "9876543210",
                "city": "Pune",
                "country": "India",
                "nationality": "Indian",
                "skills": [{"name": "Rust", "category": "Technical", "level": "Advanced"}],
                "education": [{"institution": "IIT Bombay", "degree": "Undergraduate", "major": "CS", "cgpa": 9.1}],
                "work_authorization": {"visa_status": "Citizen / Permanent Resident", "expected_ctc": "25 LPA", "notice_period_days": 30},
            }
            save_a = await ac.put("/api/v1/career-profile", headers={"Authorization": f"Bearer {token_a}"}, json=payload_a)
            assert save_a.status_code == 200

            # 3. User B signs up with a NEW email -> profile MUST still be completely empty
            token_b = await _signup_and_get_token(ac, email_b, password, "Bob Example")
            prof_b_initial = await ac.get("/api/v1/career-profile", headers={"Authorization": f"Bearer {token_b}"})
            assert prof_b_initial.status_code == 200
            assert prof_b_initial.json()["email"] == email_b
            _assert_profile_is_empty(prof_b_initial.json())

            # 4. User B saves their own distinct details
            payload_b = {
                "first_name": "Bob",
                "last_name": "Example",
                "full_name": "Bob Example",
                "city": "Delhi",
                "skills": [{"name": "Go", "category": "Technical", "level": "Intermediate"}],
            }
            save_b = await ac.put("/api/v1/career-profile", headers={"Authorization": f"Bearer {token_b}"}, json=payload_b)
            assert save_b.status_code == 200

            # 5. User A logs in again -> sees ONLY User A's saved details
            login_a = await ac.post("/api/v1/auth/login", json={"email": email_a, "password": password})
            assert login_a.status_code == 200
            token_a2 = login_a.json()["access_token"]
            prof_a_again = await ac.get("/api/v1/career-profile", headers={"Authorization": f"Bearer {token_a2}"})
            assert prof_a_again.status_code == 200
            data_a = prof_a_again.json()
            assert data_a["email"] == email_a
            assert data_a["first_name"] == "Alice"
            assert data_a["city"] == "Pune"
            assert data_a["country"] == "India"
            assert data_a["skills"][0]["name"] == "Rust"
            assert data_a["education"][0]["institution"] == "IIT Bombay"
            assert data_a["work_authorization"]["expected_ctc"] == "25 LPA"

            # 6. User B logs in again -> sees ONLY User B's saved details
            login_b = await ac.post("/api/v1/auth/login", json={"email": email_b, "password": password})
            assert login_b.status_code == 200
            token_b2 = login_b.json()["access_token"]
            prof_b_again = await ac.get("/api/v1/career-profile", headers={"Authorization": f"Bearer {token_b2}"})
            assert prof_b_again.status_code == 200
            data_b = prof_b_again.json()
            assert data_b["email"] == email_b
            assert data_b["first_name"] == "Bob"
            assert data_b["city"] == "Delhi"
            assert data_b["skills"][0]["name"] == "Go"
            assert data_b["education"] == []
            assert not data_b.get("country")

            # 7. Deleting User B cascades cleanly without affecting User A
            user_b_doc = await user_repo.get_by_email(email_b)
            user_b_id = user_b_doc["_id"]
            del_b = await ac.delete("/api/v1/auth/account", headers={"Authorization": f"Bearer {token_b2}"})
            assert del_b.status_code == 200
            assert await user_repo.get_by_id(user_b_id) is None
            assert await career_profile_repo.get_by_user_id(user_b_id) is None
            prof_a_still = await ac.get("/api/v1/career-profile", headers={"Authorization": f"Bearer {token_a2}"})
            assert prof_a_still.status_code == 200
            assert prof_a_still.json()["first_name"] == "Alice"
    finally:
        await _cleanup_email(email_a)
        await _cleanup_email(email_b)


@pytest.mark.asyncio
async def test_google_new_email_starts_with_empty_profile():
    email = "google_new_user@applyzen-test.com"
    await _cleanup_email(email)

    fake_resp = MagicMock()
    fake_resp.status_code = 200
    fake_resp.json.return_value = {
        "email": email,
        "email_verified": "true",
        "name": "Google New User",
        "picture": "https://example.com/pic.jpg",
    }

    fake_client = AsyncMock()
    fake_client.__aenter__.return_value = fake_client
    fake_client.get.return_value = fake_resp

    transport = ASGITransport(app=app)
    try:
        with patch("app.auth.service.httpx.AsyncClient", return_value=fake_client):
            async with AsyncClient(transport=transport, base_url="http://test") as ac:
                auth_res = await ac.post("/api/v1/auth/google", json={"id_token": "fake-google-token"})
                assert auth_res.status_code == 200
                token = auth_res.json()["access_token"]

                prof_res = await ac.get("/api/v1/career-profile", headers={"Authorization": f"Bearer {token}"})
                assert prof_res.status_code == 200
                _assert_profile_is_empty(prof_res.json())
    finally:
        await _cleanup_email(email)
