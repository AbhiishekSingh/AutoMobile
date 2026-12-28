# Step 104 - Accounts redesign: Customer Ledger + Stock Payables

Backend (restart needed; new tables/columns are created on start-up):
  app/modules/accounts/{models,service,router}.py   app/db/schema_updates.py
  new tables: ledger_entry, ledger_booking     new columns: vendor_bill.model_name, vendor_bill.qty
  new permission "LEDGER" (edit ledger details) - shows in Customer Ledger > Permission, allowed by default
Frontend (npm run build + Ctrl+Shift+R):  src/features/accounts/*  (replaces AccountsPage.jsx; no App.jsx change)

Flow:  Accounts -> Customer Ledger | Stock Payables
  Customer Ledger -> Payments & Reconciliation | Collection | Refund   (small cards, name only)
  Stock Payables  -> Vehicles (model wise) | Helmets | Parking covers | Gloves | Jackets
Payments & Reconciliation = ledger sheet columns up to Total; Voucher type + Payment mode are drop-downs (saved on pick);
Preview panel holds Insurance (drop-down), Chassis no., Engine, ATW approval, price and receipts.
The old Summary / Customer-wise tabs are folded into the two landing cards and the Preview panel.

Permission card removed from the screen (PermissionsSection.jsx is kept, unused). Landing = two plain cards, no numbers.

Step 109 - PBA payment form: Voucher type (required, starts as a guess) + Received in / bank account (optional, 11 options; "Adjusted" is Accounts-only).
  files: app/modules/payments/{router,schemas,service}.py, app/modules/accounts/service.py, src/features/payments/PaymentSection.jsx
  Saved in ledger_entry, so Accounts sees them in Payments & Reconciliation and can still change them.

Step 111 - Stock page (Vehicles): 4 small cards (In Stock / Model = allocated / Allocate = in warehouse / Upload Excel), + Add Model,
  5-column table (Location, Model, Colour code, Supplier invoice date, Status) + centred Preview pop-up (rest of the details incl. Cost).
  New column stock_unit.supplier (added automatically at start-up). Backend: GET /vstock/units gets ?place=showroom|warehouse and now returns cost + supplier.
  files: app/modules/vstock/{models,router,service,upload}.py, app/db/schema_updates.py, src/features/stock/VehicleStockPanel.jsx

Step 112 - Stock table: Allocation column (Allocated / Not allocated) replaces Location; Location is in the Preview. Edit opens inside the Preview pop-up.
  Select-all checkbox for the page; filters + Export Excel in one row; export only for ticked rows or an applied filter. File: src/features/stock/VehicleStockPanel.jsx (frontend only).

Step 113 - Stock search also matches the colour code (router.py + placeholder in VehicleStockPanel.jsx).

Step 114 - Accessories page restyled like the new Stock page (small pastel cards, one-line filter bar, soft table cards). No fields or data changed.
  File: src/features/stock/AccessoriesPanel.jsx (frontend only). Also fixes a latent 'bySize before initialization' ordering bug in the Item list sort.

Step 115 - Accessories: product pictures, new product table, inline price edit (Owner/Admin), Add accessory pop-up (several sizes/colours at once), Preview pop-up.
  New table stock_product_image (created at start-up). New endpoints: PUT /stock/product/price, POST/GET /stock/product/image.
  One-time, additive script: python -m app.seeds.accessory_images  (adds the 9 KTM accessories from the pictures + their prices; safe to re-run).
  Files: app/modules/stock/{models,router,service}.py, app/db/schema_updates.py, app/seeds/accessory_images.py (+ accessory_images/*.jpg), src/features/stock/AccessoriesPanel.jsx

Step 116 - Accessories: click a picture in the table to add / change it (Owner/Admin). The picture script now only ATTACHES to existing products (dry run first; --apply to do it; --create to add missing).

Step 117 - Owner, GM and Admin all manage vehicle stock AND accessories (add / edit / prices / pictures / receive / allocate / transfer / upload).
  Files: app/modules/stock/{router,service}.py, app/modules/vstock/router.py, src/features/stock/{Accessories,VehicleStock}Panel.jsx (comments + hint text)
