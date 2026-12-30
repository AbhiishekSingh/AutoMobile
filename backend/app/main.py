from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.database import SessionLocal, engine
from app.db.schema_updates import apply_schema_updates
from app.db import base  # noqa: F401  (registers all models)
from app.modules.auth.router import router as auth_router
from app.modules.users.router import router as users_router
from app.modules.users.me_router import router as me_router
from app.modules.leads.router import router as leads_router
from app.modules.leads.future import router as future_router
from app.modules.imports.router import router as imports_router
from app.modules.quotations.router import router as quotations_router
from app.modules.dashboard.router import router as dashboard_router
from app.modules.notifications.router import router as notifications_router
from app.modules.audit.router import router as audit_router
from app.modules.documents.router import router as documents_router
from app.modules.payments.router import router as payments_router
from app.modules.handoffs.router import router as handoffs_router
from app.modules.owner_flow.router import router as owner_flow_router
from app.modules.stock.router import router as stock_router
from app.modules.vstock.router import router as vstock_router
from app.modules.targets.router import router as targets_router
from app.modules.whatsapp.router import router as whatsapp_router
from app.modules.owner.router import router as owner_router
from app.modules.users.branch_router import router as branch_setup_router
from app.modules.auth.branch_router import router as branch_login_router
from app.modules.handoffs.public_router import router as delivery_public_router
from app.modules.insurance.router import router as insurance_router
from app.modules.accounts.router import router as accounts_router
from app.modules.invoice_read.router import router as invoice_read_router
from app.modules.final_review.router import router as final_review_router
from app.modules.cre_reports.router import router as cre_reports_router
from app.modules.rto_docs.router import router as rto_docs_router
from app.modules.sync_log.router import router as sync_log_router
from app.modules.gm.router import router as gm_router
from app.modules.cre_reports.worklist import router as cre_worklist_router
from app.modules.payments.public_router import router as payments_public_router
from app.modules.pricing.router import router as pricing_router
from app.modules.stock_requests.router import router as stock_requests_router
from app.modules.leads.service import sync_dropdown_lists
from app.modules.reports.router import router as reports_router
from app.modules.lead_reports.router import router as lead_reports_router

app = FastAPI(title="S.K. Automobiles CRM — API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.CORS_ORIGINS.split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(me_router)
app.include_router(leads_router)
app.include_router(future_router)
app.include_router(imports_router)
app.include_router(quotations_router)
app.include_router(dashboard_router)
app.include_router(notifications_router)
app.include_router(audit_router)
app.include_router(documents_router)
app.include_router(payments_router)
app.include_router(handoffs_router)
app.include_router(owner_flow_router)
app.include_router(stock_router)
app.include_router(vstock_router)
app.include_router(targets_router)
app.include_router(whatsapp_router)
app.include_router(owner_router)
app.include_router(reports_router)
app.include_router(lead_reports_router)
app.include_router(branch_setup_router)
app.include_router(branch_login_router)
app.include_router(delivery_public_router)
app.include_router(insurance_router)
app.include_router(accounts_router)
app.include_router(invoice_read_router)
app.include_router(final_review_router)
app.include_router(cre_reports_router)
app.include_router(rto_docs_router)
app.include_router(sync_log_router)
app.include_router(gm_router)
app.include_router(cre_worklist_router)
app.include_router(payments_public_router)
app.include_router(pricing_router)
app.include_router(stock_requests_router)


@app.on_event("startup")
def sync_lookups_on_startup():
    """Keep the Opportunity Status and Follow-up Disposition dropdowns in line
    with their fixed lists (app/modules/leads/service.py) on every start —
    creates missing values, switches the rest off. No manual step needed."""
    # 1. add any new database columns (e.g. lead.branch_code) — must run
    #    before anything reads the lead table
    try:
        apply_schema_updates(engine)
    except Exception as e:
        print(f"[startup] WARNING: database column update failed: {e}")

    # 2. fixed dropdown lists
    db = SessionLocal()
    try:
        for table, (active, off) in sync_dropdown_lists(db).items():
            print(f"[startup] {table}: {active} in dropdown, {off} switched off.")
    except Exception as e:   # never block the API from starting over this
        db.rollback()
        print(f"[startup] WARNING: could not sync dropdown lists: {e}")
    finally:
        db.close()


@app.get("/health")
def health():
    return {"status": "ok"}
