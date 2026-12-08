STEP 64 - Accessories stock: Helmets, Jackets, Gloves, Parking covers

Copy backend/ and frontend/ over your project. RESTART the backend (adds 3 columns to stock_item:
sub_type, price, details), then hard-refresh the browser.

Stock > Accessories now has the same layout as Vehicles:
  Stock | Item list | Add item | Upload Excel | Allocate / Move
  - Helmets have a type: Studds or KTM Branding. Sizes S, M, L, XL, XXL.
  - Jackets (KTM Mesh 6740, Street Evo 17130, Tourrain 19800) sizes S-2XL, with details from the product slides.
  - Gloves and Parking covers added.
  - Owner and Admin maintain; GM can view.
Test: Upload Excel > Add stock > choose accessories_stock_sample.xlsx > Check file > Save to stock.
Upload again with "Add stock" adds the quantities again; use "Set stock" to correct counts.
Note: checked for syntax only, not run against a live database.
