Step 100 - copy `app/` over backend/app and `src/` over frontend/src. RESTART the backend (two new tables are created on start: price_master, stock_request - no manual migration), then hard-refresh.

1. Settings: PBA sees profile read-only (server also refuses). Everyone else edits own profile. Settings link added to PBA, CRE, GM, RTO, Insurance menus.
2. Price master (/pricing, Owner/GM/Admin). Quotation form takes the on-road price from it (server enforces it). Set prices first, or quotations stay editable.
3. Stock requests (/stock-requests). PBA/CRE: "Stock" page = available models + request. Owner/GM/Admin: "Stock requests" page = allocate chassis / on order / reject. Link a request to a lead by opening /stock-requests?lead=<lead id>.
4. Delivery receipt PDF + customer page: payment-receipt style (customer, model/colour/chassis/engine/reg no, date of delivery, total paid, I AGREE / signature line).
5. Nominee correction after policy issue (Insurance case page, Insurance/CRE/Admin): reason required, logged, PBA + Insurance notified.

Files that were replaced whole (compare if you changed them since your last zip): app/main.py, app/db/base.py, app/db/schema_updates.py, app/modules/notifications/models.py, app/modules/quotations/router.py, app/modules/auth/router.py, app/modules/insurance/router.py, app/modules/handoffs/delivery_pdf.py, app/modules/handoffs/public_router.py, src/App.jsx, src/components/Layout.jsx, src/features/quotations/QuotationForm.jsx, src/features/settings/SettingsPage.jsx, src/features/insurance/InsuranceCasePage.jsx.
