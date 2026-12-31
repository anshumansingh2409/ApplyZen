"""
Tests for strict per-user billing history isolation and Admin Dashboard endpoints.
"""
import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import settings
from app.core.security import create_access_token
from app.database.mongodb import InMemoryDatabase, get_database
from app.main import app


@pytest.fixture
def isolated_db(monkeypatch):
    mem_db = InMemoryDatabase()

    def _get_mem_db():
        return mem_db

    monkeypatch.setattr("app.database.mongodb.get_database", _get_mem_db)
    monkeypatch.setattr("app.api.v1.subscriptions.get_database", _get_mem_db)
    monkeypatch.setattr("app.api.v1.admin.get_database", _get_mem_db)
    monkeypatch.setattr("app.services.payment_service.get_database", _get_mem_db)
    monkeypatch.setattr("app.database.repositories.base_repository.get_database", _get_mem_db)
    monkeypatch.setattr(settings, "ADMIN_EMAILS", "admin@applyzen.test")
    return mem_db


def _auth_header(user_id: str, email: str):
    token = create_access_token({"sub": user_id, "email": email})
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_billing_history_strict_email_and_user_isolation(isolated_db):
    await isolated_db.users.insert_one({
        "_id": "u-alice",
        "email": "alice@example.com",
        "full_name": "Alice",
        "role": "user",
        "subscription_plan": "Pro",
        "hashed_password": "secret_hash_should_not_leak",
        "created_at": "2026-12-01T10:00:00+00:00",
    })
    await isolated_db.users.insert_one({
        "_id": "u-bob",
        "email": "bob@example.com",
        "full_name": "Bob",
        "role": "user",
        "subscription_plan": "Enterprise",
        "hashed_password": "secret_hash_bob",
        "created_at": "2026-12-02T10:00:00+00:00",
    })

    # Alice's valid payment (mixed-case email should still match normalized lowercase)
    await isolated_db.payments.insert_one({
        "_id": "pay-alice-1",
        "transaction_id": "TXN_ALICE_1",
        "user_id": "u-alice",
        "user_email": "Alice@Example.com",
        "plan": "Pro",
        "plan_display_name": "Pro Copilot",
        "amount": 1499,
        "amount_paise": 149900,
        "currency": "INR",
        "payment_method": "upi_qr",
        "status": "PAID",
        "created_at": "2026-12-10T10:00:00+00:00",
    })
    # Mismatched email record attached to Alice's user_id MUST NOT leak to Alice
    await isolated_db.payments.insert_one({
        "_id": "pay-mismatch",
        "transaction_id": "TXN_MISMATCH",
        "user_id": "u-alice",
        "user_email": "other@example.com",
        "plan": "Pro",
        "amount": 1499,
        "amount_paise": 149900,
        "currency": "INR",
        "payment_method": "card",
        "status": "PAID",
        "created_at": "2026-12-11T10:00:00+00:00",
    })
    # Bob's payment
    await isolated_db.payments.insert_one({
        "_id": "pay-bob-1",
        "transaction_id": "TXN_BOB_1",
        "user_id": "u-bob",
        "user_email": "bob@example.com",
        "plan": "Enterprise",
        "plan_display_name": "Career OS Ultra",
        "amount": 3999,
        "amount_paise": 399900,
        "currency": "INR",
        "payment_method": "upi",
        "status": "PAID",
        "created_at": "2026-12-12T10:00:00+00:00",
    })

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        alice_res = await client.get(
            "/api/v1/subscriptions/history",
            headers=_auth_header("u-alice", "alice@example.com"),
        )
        assert alice_res.status_code == 200
        assert "no-store" in alice_res.headers.get("cache-control", "")
        alice_data = alice_res.json()
        assert [r["transaction_id"] for r in alice_data] == ["TXN_ALICE_1"]

        bob_res = await client.get(
            "/api/v1/subscriptions/history",
            headers=_auth_header("u-bob", "bob@example.com"),
        )
        assert bob_res.status_code == 200
        bob_data = bob_res.json()
        assert [r["transaction_id"] for r in bob_data] == ["TXN_BOB_1"]


@pytest.mark.asyncio
async def test_admin_dashboard_rbac_overview_users_billings_coupons_tickets(isolated_db):
    await isolated_db.users.insert_one({
        "_id": "u-regular",
        "email": "user@example.com",
        "full_name": "Regular User",
        "role": "user",
        "subscription_plan": "Pro",
        "hashed_password": "should_never_be_exposed",
        "created_at": "2026-12-05T10:00:00+00:00",
    })
    await isolated_db.users.insert_one({
        "_id": "u-admin",
        "email": "admin@applyzen.test",
        "full_name": "Admin Owner",
        "role": "user",
        "subscription_plan": "Enterprise",
        "hashed_password": "admin_secret_hash",
        "created_at": "2026-12-01T10:00:00+00:00",
    })
    await isolated_db.payments.insert_one({
        "_id": "pay-1",
        "order_id": "ord-1",
        "transaction_id": "TXN_USER_1",
        "user_id": "u-regular",
        "user_email": "user@example.com",
        "plan": "Pro",
        "plan_display_name": "Pro Copilot",
        "currency": "INR",
        "original_amount_paise": 149900,
        "discount_paise": 30000,
        "amount_paise": 119900,
        "amount": 1199,
        "coupon_code": "SAVE300",
        "payment_method": "upi_qr",
        "status": "PAID",
        "created_at": "2026-12-15T10:00:00+00:00",
    })
    await isolated_db.payment_orders.insert_one({
        "_id": "ord-pending",
        "cashfree_order_id": "az_pending_1",
        "user_id": "u-regular",
        "user_email": "user@example.com",
        "plan_name": "Enterprise",
        "plan_display_name": "Career OS Ultra",
        "currency": "INR",
        "original_amount_paise": 399900,
        "discount_paise": 0,
        "final_amount_paise": 399900,
        "preferred_method": "card",
        "status": "CREATED",
        "created_at": "2026-12-20T10:00:00+00:00",
    })
    await isolated_db.support_requests.insert_one({
        "_id": "tkt-1",
        "user_id": "u-regular",
        "category": "Billing",
        "subject": "Invoice copy",
        "message": "Need GST invoice",
        "status": "OPEN",
        "created_at": "2026-12-21T10:00:00+00:00",
    })

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Non-admin must be blocked on every admin route
        user_hdr = _auth_header("u-regular", "user@example.com")
        for path in [
            "/api/v1/admin/overview",
            "/api/v1/admin/users",
            "/api/v1/admin/billings",
            "/api/v1/admin/tickets",
            "/api/v1/subscriptions/admin/coupons",
        ]:
            r = await client.get(path, headers=user_hdr)
            assert r.status_code == 403, f"Expected 403 for {path}, got {r.status_code}"

        # Admin gets full visibility
        admin_hdr = _auth_header("u-admin", "admin@applyzen.test")

        ov_res = await client.get("/api/v1/admin/overview", headers=admin_hdr)
        assert ov_res.status_code == 200
        ov = ov_res.json()
        assert ov["kpis"]["total_users"] == 1  # admin excluded from client user counts
        assert ov["kpis"]["total_revenue_paise"] == 119900
        assert ov["kpis"]["pending_orders"] == 1
        assert ov["kpis"]["open_tickets"] == 1

        usr_res = await client.get("/api/v1/admin/users", headers=admin_hdr)
        assert usr_res.status_code == 200
        users = usr_res.json()["users"]
        assert len(users) == 1  # only regular client, never admin
        assert users[0]["email"] == "user@example.com"
        for u in users:
            assert "hashed_password" not in u

        bil_res = await client.get("/api/v1/admin/billings", headers=admin_hdr)
        assert bil_res.status_code == 200
        bil = bil_res.json()
        assert len(bil["billings"]) == 2  # 1 paid + 1 pending order
        assert bil["summary"]["total_revenue_paise"] == 119900
        assert bil["summary"]["total_discount_paise"] == 30000
        assert bil["summary"]["pending_count"] == 1

        # Coupon creation by admin
        cpn_res = await client.post(
            "/api/v1/subscriptions/admin/coupons",
            headers=admin_hdr,
            json={
                "code": "WELCOME25",
                "discount_type": "percent",
                "discount_value": 25,
                "max_uses_per_user": 1,
                "is_active": True,
            },
        )
        assert cpn_res.status_code == 200
        assert cpn_res.json()["code"] == "WELCOME25"

        # Ticket status update by admin
        tkt_res = await client.patch(
            "/api/v1/admin/tickets/tkt-1",
            headers=admin_hdr,
            json={"status": "RESOLVED"},
        )
        assert tkt_res.status_code == 200
        assert tkt_res.json()["status"] == "RESOLVED"
