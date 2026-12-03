-- Fabric delivery as a date range (Shipments sheet, "Fab. Del. Date"): the existing expected_delivery stays the LAST day (what the risk rules use),
-- expected_from is the first day. Blank = a single date / nothing typed. Safe to run twice.
alter table fabrics add column if not exists expected_from date;
