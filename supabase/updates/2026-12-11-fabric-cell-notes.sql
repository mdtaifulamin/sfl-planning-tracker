-- Notes ("cell comments") on the Excess and Leftover cells of the Fabric screen: a planner's free text about the history of the figure.
-- Blank = no note. Safe to run twice.
alter table fabrics add column if not exists excess_note text;
alter table fabrics add column if not exists leftover_note text;
