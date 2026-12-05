-- Balance adjustment on the Shipments file sheet: the qty of a fabric's delivery balance the planner will not need (a minus number adds to
-- the balance). Typed on a cumulative fabric row and shared over the PO items behind it; Deli. Bal = Fabric QTY - Received - adjustment.
-- Safe to run twice.
alter table shipment_fabric_notes add column if not exists balance_adjust numeric;
