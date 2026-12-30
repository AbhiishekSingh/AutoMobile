Step 149 - new flow: Booking -> Payment + Invoice details -> Insurance -> RTO -> Delivery

1. Copy backend/ and frontend/ over your project.
2. Restart the backend (sudo systemctl restart skcrm-backend / restart uvicorn on localhost).
3. To clear the old test data and load new data in the new flow (TEST / LOCAL DATABASE ONLY):
     python -m app.seeds.reset_flow_data --yes-this-is-test-data
     python -m app.seeds.demo_pipeline --yes-this-is-test-data --allow-existing-bookings
   (reset deletes bookings, payments, quotations, approvals, insurance, RTO, invoices, follow-ups, test rides and stage
    history, and puts every lead back to OPEN. Users, branches, models, prices, stock list and the imported leads are kept.)
   Do NOT run app.seeds.demo_more - it is still in the old order.
