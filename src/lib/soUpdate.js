// soUpdate.js — compares a new fabric booking with the fabric lines already saved for an SO, so the Update tab
// can show what is new / changed before anything is saved. Fabric lines missing from the new file are never removed.
// Depends on: nothing. Used by: Update tab (pages/updateSo.js).

const FIELDS = ['required', 'dia', 'description', 'unit', 'color_code'];
const norm = (f, v) => (f === 'required' ? String(Number(v ?? 0)) : String(v ?? ''));

/**
 * @param {{sap_name:string, fabrics:object[]}[]} savedStyles  the order's styles with their saved fabric lines
 * @param {{styleName:string, material:string, required:number, dia:string, description:string, unit:string, colorCode:string|null}[]} incoming parseFabricBooking rows
 * @returns {{added:object[], changed:{row:object, fields:string[]}[], same:number}}
 */
export function diffFabrics(savedStyles, incoming) {
  const saved = new Map(savedStyles.flatMap((s) => (s.fabrics ?? []).map((f) => [`${s.sap_name}|${f.material}`, f])));
  const added = [], changed = [];
  let same = 0;
  for (const f of incoming) {
    const old = saved.get(`${f.styleName}|${f.material}`);
    if (!old) { added.push(f); continue; }
    const now = { required: f.required, dia: f.dia, description: f.description, unit: f.unit, color_code: f.colorCode };
    const fields = FIELDS.filter((k) => norm(k, old[k]) !== norm(k, now[k]));
    if (fields.length) changed.push({ row: f, fields, before: old }); else same++;
  }
  return { added, changed, same };
}
