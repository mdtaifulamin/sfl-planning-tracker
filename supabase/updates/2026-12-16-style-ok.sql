-- Shipments file sheet: the "all OK" toggle of a style for a week. Kept on each of the style's lines in that period (a style is all OK when every
-- one of its lines is). Safe to run twice.
alter table shipment_line_notes add column if not exists style_ok boolean;
