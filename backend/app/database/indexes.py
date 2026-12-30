"""
ApplyZen MongoDB Index Setup
Configures indexes for fast queries and deduplication constraints.
"""
from app.core.logging import logger

async def setup_indexes(db):
    try:
        # Users
        await db.users.create_index([("email", 1)], unique=True)
        await db.users.create_index([("username", 1)], unique=True, sparse=True)

        # Career Profile
        await db.career_profiles.create_index([("user_id", 1)], unique=True)

        # Resumes & Stored Original PDFs
        await db.resumes.create_index([("user_id", 1), ("is_preferred", 1)])
        await db.resume_files.create_index([("resume_id", 1)], unique=True)
        await db.opportunity_files.create_index([("opportunity_id", 1)], unique=True)

        # Opportunities
        try:
            existing_opp_indexes = await db.opportunities.index_information()
            old_opp_msg_idx = existing_opp_indexes.get("user_id_1_provider_message_id_1")
            if old_opp_msg_idx:
                await db.opportunities.drop_index("user_id_1_provider_message_id_1")
                logger.info("Dropped legacy user_id_1_provider_message_id_1 index on opportunities.")
        except Exception as idx_err:
            logger.debug(f"Opportunity index inspect note: {idx_err}")

        await db.opportunities.create_index([("user_id", 1), ("company", 1), ("role", 1)])
        await db.opportunities.create_index([("user_id", 1), ("created_at", -1)])
        await db.opportunities.create_index([("user_id", 1), ("email_received_at", -1)])
        await db.opportunities.create_index([("user_id", 1), ("connected_account", 1), ("email_received_at", -1)])
        await db.opportunities.create_index(
            [("user_id", 1), ("connected_account", 1), ("provider_message_id", 1)],
            unique=True,
            sparse=True
        )
        await db.opportunities.create_index([("deadline", 1)])

        # Ingested Emails (Fast deduplication & incremental tracking scoped per connected mailbox)
        try:
            existing_ing_indexes = await db.ingested_emails.index_information()
            old_ing_idx = existing_ing_indexes.get("user_id_1_message_id_1")
            if old_ing_idx:
                await db.ingested_emails.drop_index("user_id_1_message_id_1")
                logger.info("Dropped legacy user_id_1_message_id_1 index on ingested_emails.")
        except Exception as idx_err:
            logger.debug(f"Ingested emails index inspect note: {idx_err}")

        await db.ingested_emails.create_index([("user_id", 1), ("connected_account", 1), ("message_id", 1)], unique=True)
        await db.ingested_emails.create_index([("user_id", 1), ("connected_account", 1), ("ingested_at", -1)])

        # Per-Mailbox Sync Checkpoints (preserves disconnect/last-sync timestamp across account switches)
        await db.mailbox_sync_state.create_index(
            [("user_id", 1), ("provider", 1), ("account_email", 1)],
            unique=True
        )

        # Applications
        try:
            existing_app_indexes = await db.applications.index_information()
            old_idx = existing_app_indexes.get("user_id_1_opportunity_id_1")
            if old_idx and "partialFilterExpression" not in old_idx:
                await db.applications.drop_index("user_id_1_opportunity_id_1")
                logger.info("Dropped legacy non-partial user_id_1_opportunity_id_1 index on applications.")
        except Exception as idx_err:
            logger.debug(f"Index inspect note: {idx_err}")

        await db.applications.create_index(
            [("user_id", 1), ("opportunity_id", 1)],
            unique=True,
            partialFilterExpression={"opportunity_id": {"$type": "string"}}
        )
        await db.applications.create_index([("user_id", 1), ("connected_account", 1), ("updated_at", -1)])
        await db.applications.create_index([("status", 1)])
        await db.applications.create_index([("deadline", 1)])

        # Application Events
        await db.application_events.create_index([("application_id", 1), ("created_at", 1)])

        # Notifications
        await db.notifications.create_index([("user_id", 1), ("is_read", 1), ("created_at", -1)])

        # Coupons & Redemptions
        await db.coupons.create_index([("code", 1)], unique=True)
        await db.coupons.create_index([("is_active", 1), ("expires_at", 1)])
        await db.coupon_redemptions.create_index([("coupon_code", 1), ("user_id", 1)])
        await db.coupon_redemptions.create_index([("order_id", 1)], unique=True, sparse=True)

        # Payment Orders & Verified Payments (Cashfree)
        await db.payment_orders.create_index([("cashfree_order_id", 1)], unique=True, sparse=True)
        await db.payment_orders.create_index([("user_id", 1), ("created_at", -1)])
        await db.payments.create_index([("cf_payment_id", 1)], unique=True, sparse=True)
        await db.payments.create_index([("user_id", 1), ("created_at", -1)])

        logger.info("MongoDB indexes verified/created successfully.")
    except Exception as e:
        logger.warning(f"Note on index creation: {e}")
