"""
Tests for Gmail-gated visibility, per-account isolation on switch/reconnect,
rolling 1-month sync cutoff, and in-place Application Pipeline updates
for Admit Cards, Assessment Links, Interviews, and Lifecycle emails.
"""
import uuid
from datetime import datetime, timezone, timedelta
import pytest

from app.database.mongodb import get_database
from app.database.repositories.opportunity_repository import opportunity_repo
from app.database.repositories.application_repository import application_repo
from app.api.v1.opportunities import list_opportunities
from app.api.v1.applications import list_applications
from app.ai.agents.orchestrator_agent import career_orchestrator
from app.services.gmail_service import gmail_service, SYNC_LOOKBACK_DAYS
from app.services.inbox_state import (
    get_last_month_cutoff,
    get_mailbox_sync_cutoff,
    prepare_mailbox_connect_catchup,
    record_mailbox_synced,
    record_mailbox_disconnected,
    backfill_application_accounts_from_opportunities,
)
from app.ai.agents.opportunity_agent import opportunity_agent


async def _set_gmail_conn(db, user_id: str, email: str, active: bool = True, refresh_token: str = "rt_test"):
    now_iso = datetime.now(timezone.utc).isoformat()
    doc = {
        "user_id": user_id,
        "provider": "gmail",
        "auth_type": "oauth",
        "account_email": email,
        "last_connected_email": email,
        "account_name": email.split("@")[0],
        "access_token": f"tok_{email}",
        "refresh_token": refresh_token,
        "token_expires_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
        "is_active": active,
        "needs_reconnect": False,
        "auth_error": None,
        "connected_at": now_iso,
        "last_synced": now_iso,
        "updated_at": now_iso,
    }
    await db.oauth_connections.update_one(
        {"user_id": user_id, "provider": "gmail"},
        {"$set": doc},
        upsert=True
    )


async def _cleanup_user(db, user_id: str):
    await db.oauth_connections.delete_many({"user_id": user_id})
    await db.opportunities.delete_many({"user_id": user_id})
    await db.applications.delete_many({"user_id": user_id})
    await db.notifications.delete_many({"user_id": user_id})
    await db.ingested_emails.delete_many({"user_id": user_id})


def test_last_month_cutoff_window():
    cutoff = get_last_month_cutoff(SYNC_LOOKBACK_DAYS)
    delta = datetime.now(timezone.utc) - cutoff
    assert 29.9 <= delta.total_seconds() / 86400.0 <= 30.1


@pytest.mark.asyncio
async def test_disconnected_hides_data_and_switching_restores_previous_account():
    db = get_database()
    user_id = f"test_iso_{uuid.uuid4().hex[:8]}"
    user = {"_id": user_id, "email": "owner@applyzen.test"}
    alice_email = "alice@gmail.com"
    bob_email = "bob@gmail.com"

    try:
        await _cleanup_user(db, user_id)

        # Seed Alice's opportunity & application
        alice_opp_id = f"opp_alice_{user_id}"
        alice_app_id = f"app_alice_{user_id}"
        await opportunity_repo.create({
            "_id": alice_opp_id,
            "user_id": user_id,
            "connected_account": alice_email,
            "provider": "gmail",
            "company": "Infosys",
            "role": "System Engineer",
            "status": "READY_FOR_REVIEW",
            "email_received_at": datetime.now(timezone.utc).isoformat(),
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        await application_repo.create({
            "_id": alice_app_id,
            "user_id": user_id,
            "connected_account": alice_email,
            "provider": "gmail",
            "opportunity_id": alice_opp_id,
            "company": "Infosys",
            "role": "System Engineer",
            "status": "SUBMITTED",
            "timeline": [{"title": "Submitted", "description": "Initial", "status_tag": "SUBMITTED", "timestamp": datetime.now(timezone.utc).isoformat()}],
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })

        # 1. Disconnected -> NOTHING shown in opportunities OR applications (no hardcoded Penthara/micro1/Outlier)
        assert await list_opportunities(current_user=user) == []
        assert await list_applications(status=None, current_user=user) == []

        # 2. Connect Alice -> Alice's data shows up
        await _set_gmail_conn(db, user_id, alice_email, active=True, refresh_token="rt_alice")
        opps_alice = await list_opportunities(current_user=user)
        apps_alice = await list_applications(status=None, current_user=user)
        assert len(opps_alice) == 1
        assert opps_alice[0]["company"] == "Infosys"
        assert len(apps_alice) == 1
        assert apps_alice[0]["company"] == "Infosys"

        # 3. Disconnect Alice -> hidden again, credentials unset, data preserved in DB
        await gmail_service.disconnect(user_id)
        assert await list_opportunities(current_user=user) == []
        assert await list_applications(status=None, current_user=user) == []
        disc_conn = await db.oauth_connections.find_one({"user_id": user_id, "provider": "gmail"})
        assert disc_conn is not None
        assert disc_conn["is_active"] is False
        assert disc_conn.get("access_token") is None
        assert disc_conn.get("refresh_token") is None
        assert await opportunity_repo.get_by_id(alice_opp_id) is not None
        assert await application_repo.get_by_id(alice_app_id) is not None

        # 4. Connect Bob -> Alice's data does NOT show up; Bob's own duplicate-check is independent
        await _set_gmail_conn(db, user_id, bob_email, active=True, refresh_token="rt_bob")
        assert await list_opportunities(current_user=user) == []
        assert await list_applications(status=None, current_user=user) == []

        dup_for_bob = await opportunity_repo.find_duplicate(
            user_id=user_id,
            company="Infosys",
            role="System Engineer",
            connected_account=bob_email
        )
        assert dup_for_bob is None

        bob_opp_id = f"opp_bob_{user_id}"
        await opportunity_repo.create({
            "_id": bob_opp_id,
            "user_id": user_id,
            "connected_account": bob_email,
            "provider": "gmail",
            "company": "TCS",
            "role": "Software Developer",
            "status": "DETECTED",
            "email_received_at": datetime.now(timezone.utc).isoformat(),
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        opps_bob = await list_opportunities(current_user=user)
        assert [o["company"] for o in opps_bob] == ["TCS"]

        # 5. Reconnect Alice -> Alice's original opportunity and application return AS-IS (without Bob's TCS)
        await _set_gmail_conn(db, user_id, alice_email, active=True, refresh_token="rt_alice_2")
        opps_alice_back = await list_opportunities(current_user=user)
        apps_alice_back = await list_applications(status=None, current_user=user)
        assert [o["company"] for o in opps_alice_back] == ["Infosys"]
        assert [a["_id"] for a in apps_alice_back] == [alice_app_id]
        assert apps_alice_back[0]["status"] == "SUBMITTED"
    finally:
        await _cleanup_user(db, user_id)


@pytest.mark.asyncio
async def test_pipeline_updates_existing_app_on_admit_card_and_assessment_link():
    db = get_database()
    user_id = f"test_pipe_{uuid.uuid4().hex[:8]}"
    account = "student@gmail.com"

    try:
        await _cleanup_user(db, user_id)
        app_id = f"app_acc_{user_id}"
        await application_repo.create({
            "_id": app_id,
            "user_id": user_id,
            "connected_account": account,
            "provider": "gmail",
            "company": "Accenture",
            "role": "Associate Software Engineer",
            "status": "SUBMITTED",
            "timeline": [
                {"title": "Applied", "description": "Submitted form", "status_tag": "SUBMITTED", "timestamp": "2026-12-01T10:00:00+00:00"}
            ],
            "created_at": "2026-12-01T10:00:00+00:00",
            "updated_at": "2026-12-01T10:00:00+00:00",
        })

        # 1. Assessment link arrives -> updates EXISTING Accenture application to ASSESSMENT
        res_assess = await career_orchestrator.route_pipeline_email(
            user_id=user_id,
            subject="Accenture Online Assessment Link - Action Required",
            body="Dear Candidate, Please take your online test using this assessment link: https://assessment.accenture.com/start/123 on 24 Dec 2026.",
            source_email="talent@accenture.com",
            provider_message_id="msg_assess_1",
            connected_account=account,
            provider="gmail"
        )
        assert res_assess is not None
        assert res_assess["action"] == "updated"
        assert res_assess["application_id"] == app_id
        updated = await application_repo.get_by_id(app_id)
        assert updated["status"] == "ASSESSMENT"
        assert updated["application_url"] == "https://assessment.accenture.com/start/123"
        assert len(updated["timeline"]) == 2

        # Duplicate message ID must be skipped cleanly
        res_dup = await career_orchestrator.route_pipeline_email(
            user_id=user_id,
            subject="Accenture Online Assessment Link - Action Required",
            body="Assessment link: https://assessment.accenture.com/start/123",
            source_email="talent@accenture.com",
            provider_message_id="msg_assess_1",
            connected_account=account,
            provider="gmail"
        )
        assert res_dup["status"] == "duplicate_skipped"
        assert len((await application_repo.get_by_id(app_id))["timeline"]) == 2

        # 2. Admit card arrives -> updates SAME Accenture application to ADMIT_CARD
        res_admit = await career_orchestrator.route_pipeline_email(
            user_id=user_id,
            subject="Accenture Admit Card / Hall Ticket Issued",
            body="Download your admit card now at https://assessment.accenture.com/hallticket/456 Exam Date: 26 Dec 2026.",
            source_email="talent@accenture.com",
            provider_message_id="msg_admit_2",
            connected_account=account,
            provider="gmail"
        )
        assert res_admit is not None
        assert res_admit["action"] == "updated"
        assert res_admit["application_id"] == app_id
        updated2 = await application_repo.get_by_id(app_id)
        assert updated2["status"] == "ADMIT_CARD"
        assert updated2["is_admit_card"] is True
        assert updated2["application_url"] == "https://assessment.accenture.com/hallticket/456"
        assert len(updated2["timeline"]) == 3

        # Ensure still only 1 Accenture application exists in pipeline
        all_apps = await application_repo.list_by_user(user_id, connected_accounts=[account])
        assert len(all_apps) == 1
    finally:
        await _cleanup_user(db, user_id)


@pytest.mark.asyncio
async def test_backfill_legacy_application_account_only_touches_linked_opps():
    db = get_database()
    user_id = f"test_bf_{uuid.uuid4().hex[:8]}"
    try:
        await _cleanup_user(db, user_id)
        opp_id = f"opp_leg_{user_id}"
        await opportunity_repo.create({
            "_id": opp_id,
            "user_id": user_id,
            "connected_account": "prev@gmail.com",
            "company": "Wipro",
            "role": "Developer",
        })
        await application_repo.create({
            "_id": f"app_linked_{user_id}",
            "user_id": user_id,
            "opportunity_id": opp_id,
            "company": "Wipro",
            "role": "Developer",
            "status": "SUBMITTED",
        })
        await application_repo.create({
            "_id": f"app_other_{user_id}",
            "user_id": user_id,
            "opportunity_id": "some_unrelated_opp",
            "company": "OtherCo",
            "role": "Intern",
            "status": "SUBMITTED",
        })

        modified = await backfill_application_accounts_from_opportunities(user_id, "prev@gmail.com")
        assert modified == 1
        assert (await application_repo.get_by_id(f"app_linked_{user_id}"))["connected_account"] == "prev@gmail.com"
        assert (await application_repo.get_by_id(f"app_other_{user_id}")).get("connected_account") is None
    finally:
        await _cleanup_user(db, user_id)


@pytest.mark.asyncio
async def test_reconnect_catchup_since_disconnect_across_account_switch():
    db = get_database()
    user_id = f"test_cu_{uuid.uuid4().hex[:8]}"
    try:
        await db.mailbox_sync_state.delete_many({"user_id": user_id})

        # Account A disconnected 50 days ago (older than default 30-day window!)
        old_disc = (datetime.now(timezone.utc) - timedelta(days=50)).isoformat()
        await record_mailbox_disconnected(user_id, "alice@gmail.com", provider="gmail", disconnected_at_iso=old_disc)

        # User connects Account B (brand new -> default ~30-day window)
        await prepare_mailbox_connect_catchup(user_id, "bob@gmail.com", provider="gmail", default_days=30)
        bob_cutoff = await get_mailbox_sync_cutoff(user_id, "bob@gmail.com", provider="gmail", default_days=30)
        bob_days = (datetime.now(timezone.utc) - bob_cutoff).total_seconds() / 86400.0
        assert 29.8 <= bob_days <= 30.2

        # User switches back to Account A -> MUST catch up from ~50 days ago (not just 30 days!)
        catchup = await prepare_mailbox_connect_catchup(user_id, "alice@gmail.com", provider="gmail", default_days=30)
        assert catchup is not None
        alice_cutoff = await get_mailbox_sync_cutoff(user_id, "alice@gmail.com", provider="gmail", default_days=30)
        alice_days = (datetime.now(timezone.utc) - alice_cutoff).total_seconds() / 86400.0
        assert alice_days >= 49.9

        # After successful sync finishes, catchup_since clears so normal polling uses 30-day floor
        await record_mailbox_synced(user_id, "alice@gmail.com", provider="gmail")
        after_cutoff = await get_mailbox_sync_cutoff(user_id, "alice@gmail.com", provider="gmail", default_days=30)
        after_days = (datetime.now(timezone.utc) - after_cutoff).total_seconds() / 86400.0
        assert 29.8 <= after_days <= 30.2
    finally:
        await db.mailbox_sync_state.delete_many({"user_id": user_id})


def test_crio_promo_filtering_and_company_extraction():
    # Crio scholarship promo must NOT be treated as opportunity or interview invite
    ok_promo, _ = opportunity_agent.is_career_opportunity(
        text="Today is the last day to apply for the NextGen Tech Scholarship. Speak to a counsellor.",
        subject="Final call to complete your application",
        from_addr="Deepika <team@crio.in>"
    )
    assert ok_promo is False

    is_int_promo, _ = opportunity_agent.is_interview_invitation(
        text="You have been shortlisted for the Black Friday Special Scholarship. Technical challenge your skills.",
        subject="You've Been Shortlisted for an Exclusive Opportunity!",
        from_addr="Preeti <team@crio.in>"
    )
    assert is_int_promo is False

    # Genuine Crio job alert MUST pass AND extract real company name (NOT sender first name!)
    ok_real, _ = opportunity_agent.is_career_opportunity(
        text="Hi, Myntra is hiring Senior Software Engineers - Frontend in Bengaluru. Apply today.",
        subject="Ready for a New Opportunity at Myntra?",
        from_addr="Deepika <team@crio.in>"
    )
    assert ok_real is True

    comp_lenskart = opportunity_agent._extract_company(
        text="Hi, Lenskart is hiring Software Developer for their Bengaluru location.",
        source_email="Rohan <info@crio.in>",
        subject_line="Check Out This Software Developer Opening at Lenskart"
    )
    assert comp_lenskart == "Lenskart"

    comp_freshworks = opportunity_agent._extract_company(
        text="Hi, Freshworks is hiring Software Engineers (Frontend) for a full-time role in Bengaluru.",
        source_email="Rohan <info@crio.in>",
        subject_line="Freshworks Frontend Role"
    )
    assert comp_freshworks == "Freshworks"

    comp_disney = opportunity_agent._extract_company(
        text="Hi, The Walt Disney Company is hiring a Software Engineer II for a full-time role in Bengaluru.",
        source_email="Neha <info@crio.in>",
        subject_line="Software Engineer II Opening"
    )
    assert comp_disney in ("The Walt Disney Company", "Walt Disney Company")

    comp_accenture = opportunity_agent._extract_company(
        text="Hi, Accenture is hiring a Software Engineer in Pune.",
        source_email="Anika <info@crio.in>",
        subject_line="New Software Engineer Opening at Accenture"
    )
    assert comp_accenture == "Accenture"
