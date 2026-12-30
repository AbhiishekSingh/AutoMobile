"""RESET the sales-flow test data (TEST / LOCAL databases only).

  python -m app.seeds.reset_flow_data --yes-this-is-test-data

Deletes every booking, payment, quotation, Owner approval, insurance file, RTO file, invoice, delivery record,
final review, ATW request, follow-up, test ride, stage history and lead-linked notification, releases the stock units
that were sold to a customer, and puts every lead back to OPEN. Imported customers and leads, users, branches, bike
models, prices and the stock list are KEPT.  Then load fresh data in the new flow with:

  python -m app.seeds.demo_pipeline --yes-this-is-test-data --allow-existing-bookings

It never touches users, branches or settings. Do NOT run it once real customers exist.
"""
import sys

from sqlalchemy import inspect, text

from app.core.database import SessionLocal, engine
from app.db import base as _base  # noqa: F401  (registers all models)

# children first
DELETE = ["whatsapp_message", "customer_document", "insurance_policy_history", "insurance_case", "rto_case", "invoice_detail",
          "delivery_record", "final_review", "atw_approval", "owner_approval", "owner_stage_approval", "stock_request",
          "payment", "booking", "quotation", "test_ride", "lead_followup", "lead_model_interest", "lead_stage_history"]


def main():
    if "--yes-this-is-test-data" not in sys.argv:
        print("Refusing to run: add --yes-this-is-test-data. This DELETES all bookings, payments, quotations, insurance, RTO, invoices,")
        print("follow-ups and stage history and puts every lead back to OPEN. Test / local databases only.")
        return
    have = set(inspect(engine).get_table_names())
    db = SessionLocal()
    try:
        for t in DELETE:
            if t in have:
                n = db.execute(text(f'DELETE FROM "{t}"')).rowcount
                print(f"  {t}: {n} deleted")
        if "notification" in have:
            cols = {c["name"] for c in inspect(engine).get_columns("notification")}
            if "lead_id" in cols:
                print(f"  notification: {db.execute(text('DELETE FROM notification WHERE lead_id IS NOT NULL')).rowcount} deleted")
        if "stock_unit" in have:
            n = db.execute(text("UPDATE stock_unit SET lead_id = NULL, sold_at = NULL, status = 'IN_STOCK' WHERE lead_id IS NOT NULL")).rowcount
            print(f"  stock_unit: {n} released back to stock")
        n = db.execute(text("UPDATE lead SET enquiry_stage = 'OPEN', next_followup_at = NULL, first_contact_at = NULL")).rowcount
        print(f"  lead: {n} put back to OPEN")
        db.commit()
        print("Done. Now run: python -m app.seeds.demo_pipeline --yes-this-is-test-data --allow-existing-bookings")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
