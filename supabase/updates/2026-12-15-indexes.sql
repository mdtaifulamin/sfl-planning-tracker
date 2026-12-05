-- Speed: indexes on the links the app reads all the time (Supabase's performance check lists them as missing).
-- Reading an SO joins styles -> POs; removing a fabric looks up its sheet notes. Safe to run twice; nothing is changed but speed.
create index if not exists pos_style_id_idx on pos (style_id);
create index if not exists shipment_fabric_notes_fabric_idx on shipment_fabric_notes (fabric_id);
create index if not exists style_aliases_style_idx on style_aliases (style_id);
