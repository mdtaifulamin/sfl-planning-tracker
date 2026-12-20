// dbSupabase.js — the real shared data store: same functions as dbDemo.js, backed by Supabase.
// Every function maps to one or a few table calls; the database stamps who/when and logs changes.
// Depends on: vendor/supabase.umd.js (loaded by index.html as window.supabase), lib/checks, lib/customReports/storeRules. Used by: db.js.

import { applyLineEdits, validateEdit } from '../lib/lineEdits.js';
import { isCommonItem } from '../lib/commonItems.js';
import { cancelledSet, withoutCancelled } from '../lib/cancelledPos.js';
import { flagKey } from '../lib/checks.js';
import { RESTORE_TABLES } from '../lib/archiveFile.js';
import { diffPlans } from '../lib/shipmentDiff.js';
import { cleanWeekStart } from '../lib/shipmentWeeks.js';
import { cleanItems, DEFAULT_ITEMS } from '../lib/leadDays.js';
import { unknownSoPos, fixSoNumbers } from '../lib/soFix.js';
import { cleanTask } from '../lib/routine.js';
import { cleanPp } from '../lib/preproduction.js';
import { cleanReport, rowToReport, byStripOrder, canBuild, changedError, duplicateTitleError, NOT_ALLOWED, NOT_BUILDER } from '../lib/customReports/storeRules.js';
import { lineToRow, rowToLine, rowToChange, byKey, noteRowToLine, noteRowToFabric, lineNoteValuesToRow, fabricNoteValuesToRow, fabricRowIsEmpty,
  shippedRowToDb, shippedRowFromDb, uploadFromDb, correctionFromDb, correctionToDb, columnFromDb } from '../lib/planRows.js';

const ok = ({ data, error }) => { if (error) throw new Error(/row-level security/i.test(error.message) ? 'Read-only access: ask an admin to give you read/write access.' : error.message); return data; };
const styleKey = (n) => String(n ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
// the custom reports SQL update (supabase/updates/2026-12-22-custom-reports.sql) is not run yet
const reportsMissing = (e) => /custom_reports/.test(e?.message ?? '') || e?.code === '42P01' || e?.code === 'PGRST205';
const REPORTS_NOT_READY = 'Reports are waiting for the database update: an admin runs supabase/updates/2026-12-22-custom-reports.sql (docs/setup.md, "Custom reports").';
const chunks = (rows, n = 500) => Array.from({ length: Math.ceil(rows.length / n) }, (_, i) => rows.slice(i * n, i * n + n));

export function createSupabaseDb(url, key) {
  const sb = globalThis.supabase.createClient(url, key);
  let profile = null;

  const upsertRows = async (table, rows, onConflict) => {
    const out = [];
    for (const part of chunks(rows)) out.push(...ok(await sb.from(table).upsert(part, { onConflict }).select()));
    return out;
  };

  // cancelled POs (supabase/updates/2026-12-24-cancelled-pos.sql): until that script has been run the table is missing; reading it then gives an empty list
  const CANCELLED_SQL = 'The cancelled-PO table is not in the database yet: run supabase/updates/2026-12-24-cancelled-pos.sql in the Supabase SQL Editor.';
  const cancelledRows = async (soId) => {
    const res = await sb.from('cancelled_pos').select('po_no, reason, updated_at').eq('so_id', soId).order('po_no');
    if (res.error) { if (/cancelled_pos/.test(res.error.message ?? '')) return []; throw res.error; }
    return res.data;
  };

  /** Reads every row of a query, 1000 at a time (Supabase returns at most 1000 per request). `make` builds a fresh query each time. */
  const selectAll = async (make) => {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const part = ok(await make().range(from, from + 999));
      out.push(...part);
      if (part.length < 1000) return out;
    }
  };

  return {
    mode: 'supabase',
    client: sb,
    async signIn(email, password) {
      const r = ok(await sb.auth.signInWithPassword({ email, password }));
      profile = null;
      return r;
    },
    async signOut() { profile = null; ok(await sb.auth.signOut()); },
    async currentProfile() {
      if (profile) return profile;
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return null;
      profile = ok(await sb.from('profiles').select('*').eq('user_id', user.id).single());
      return profile;
    },

    async listOrders() {
      return ok(await sb.from('order_summary').select('*').order('nearest_ihod', { ascending: true, nullsFirst: false }));
    },

    async getOrder(soNo) {
      const cols = (edits) => `*, buyer:buyers(*), flags(*), styles(*, sap_lines(*), ${edits ? 'line_edits(*), ' : ''}fabrics(*, fabric_receipts(*)), color_links(*), daily_progress(*), pos(*, po_items(*, po_item_qty(*))))`;
      let res = await sb.from('sales_orders').select(cols(true)).eq('so_no', soNo);
      // the Line edits SQL update is not run yet: read the order without edits instead of failing
      if (res.error && /line_edits/.test(res.error.message)) res = await sb.from('sales_orders').select(cols(false)).eq('so_no', soNo);
      const rows = ok(res);
      const order = rows[0] ?? null;
      for (const st of order?.styles ?? []) {
        st.sap_lines = applyLineEdits(st.sap_lines ?? [], st.line_edits ?? []);
        st.fabrics = (st.fabrics ?? []).filter((f) => !isCommonItem(f.description));   // common items (hangtag loop) are not tracked
      }
      // SAP consumption (BOM) of these styles; none while the SAP consumption SQL update is not run
      const names = [...new Set((order?.styles ?? []).flatMap((st) => [st.sap_name, st.sap_name.toUpperCase()]))];
      if (names.length) {
        const res = await sb.from('sap_consumption').select('style_name, material, unit, qty_per_dozen').in('style_name', names);
        const cons = res.error ? [] : res.data;
        for (const st of order.styles) st.sap_consumption = cons.filter((c) => styleKey(c.style_name) === styleKey(st.sap_name));
      }
      return order;
    },

    async saveImport(group, buyerName = 'HUGO BOSS') {
      const buyer = ok(await sb.from('buyers').select('id').eq('name', buyerName).maybeSingle());
      const [so] = await upsertRows('sales_orders', [{ so_no: group.so, buyer_id: buyer?.id ?? null }], 'so_no');
      // POs cancelled on this SO stay off it, even when the SAP files still list them
      const cancelled = cancelledSet(await cancelledRows(so.id));
      for (const st of group.styles) {
        const [style] = await upsertRows('styles', [{ so_id: so.id, sap_name: st.sapName }], 'so_id,sap_name');
        const lines = withoutCancelled(st.lines, cancelled);
        const existing = ok(await sb.from('sap_lines').select('id, sap_item').eq('style_id', style.id));
        const keep = new Set(lines.map((l) => l.sap_item));
        const gone = existing.filter((l) => !keep.has(l.sap_item)).map((l) => l.id);
        for (const part of chunks(gone)) ok(await sb.from('sap_lines').delete().in('id', part));
        await upsertRows('sap_lines', lines.map((l) => ({ ...l, style_id: style.id })), 'style_id,sap_item');
        // SAP's excess fills a new fabric line once; after that the planner's own excess is never overwritten.
        const have = new Set(ok(await sb.from('fabrics').select('material').eq('style_id', style.id)).map((f) => f.material));
        const fresh = st.fabrics.filter((f) => !have.has(f.material)).map((f) => ({ ...f, style_id: style.id }));
        const known = st.fabrics.filter((f) => have.has(f.material)).map(({ excess, ...f }) => ({ ...f, style_id: style.id }));
        await upsertRows('fabrics', fresh, 'style_id,material');
        await upsertRows('fabrics', known, 'style_id,material');
      }
      return so.id;
    },

    async savePo(styleId, rows) {
      const [po] = await upsertRows('pos', [{ ...rows.po, style_id: styleId }], 'po_no');
      // items / cells the buyer removed from the PO are removed here too
      const savedItems = ok(await sb.from('po_items').select('id, item_no').eq('po_id', po.id));
      const keepItems = new Set(rows.items.map((i) => i.item_no));
      const dropItems = savedItems.filter((i) => !keepItems.has(i.item_no)).map((i) => i.id);
      if (dropItems.length) ok(await sb.from('po_items').delete().in('id', dropItems));
      for (const it of rows.items) {
        const { qty, ...itemValues } = it;
        const [item] = await upsertRows('po_items', [{ ...itemValues, po_id: po.id }], 'po_id,item_no');
        const savedCells = ok(await sb.from('po_item_qty').select('id, color_code, size').eq('po_item_id', item.id));
        const keepCells = new Set(qty.map((q) => `${q.color_code}|${q.size}`));
        const dropCells = savedCells.filter((c) => !keepCells.has(`${c.color_code}|${c.size}`)).map((c) => c.id);
        for (const part of chunks(dropCells)) ok(await sb.from('po_item_qty').delete().in('id', part));
        await upsertRows('po_item_qty', qty.map((q) => ({ ...q, po_item_id: item.id })), 'po_item_id,color_code,size');
      }
      return po.id;
    },

    async saveColorLinks(styleId, links) {
      ok(await sb.from('color_links').delete().eq('style_id', styleId));
      if (links.length) {
        ok(await sb.from('color_links').insert(links.map((l) => ({ style_id: styleId, sap_color_code: l.sapColorCode,
          target_kind: l.targetKind, target_ref: l.targetId, auto: !!l.auto }))));
      }
    },

    async setPriority(poItemId, priority) { ok(await sb.from('po_items').update({ priority }).eq('id', poItemId)); },
    async updateFabric(fabricId, values) { ok(await sb.from('fabrics').update(values).eq('id', fabricId)); },

    async saveFlags(soId, flags) {
      const keys = flags.map(flagKey);
      const existing = ok(await sb.from('flags').select('id, flag_key').eq('so_id', soId));
      const gone = existing.filter((f) => !keys.includes(f.flag_key)).map((f) => f.id);
      if (gone.length) ok(await sb.from('flags').delete().in('id', gone));
      if (flags.length) await upsertRows('flags', flags.map((f) => ({ so_id: soId, flag_key: flagKey(f), kind: f.kind, detail: f })), 'so_id,flag_key');
    },
    async setFlagsChecked(flagIds, checked, note) { ok(await sb.from('flags').update({ checked, note }).in('id', flagIds)); },
    async setFlagChecked(flagId, checked, note) { ok(await sb.from('flags').update({ checked, note }).eq('id', flagId)); },

    /** admin only, through the admin-users function: 'create' {email,name,password,role,tab_access?} · 'setRole' (also 'set-role') {userId, role?, can_build?, tab_access?}
     *  · 'setPassword' {userId,password} · 'remove' {userId}. can_build = the "Can build reports" tick. tab_access = {planning:'edit', shipping:'view', …}
     *  (groups in lib/tabGroups.js; null = same as the role). */
    async adminUser(action, payload) {
      const res = await sb.functions.invoke('admin-users', { body: { action, ...payload } });
      if (res.error) {
        let msg = res.error.message;
        try { const j = await res.error.context.json(); if (j?.error) msg = j.error; } catch { /* keep the generic message */ }
        if (/failed to send|not found|404/i.test(msg)) msg = 'The user function is not set up yet. See docs/setup.md, "Adding users from the app".';
        throw new Error(msg);
      }
      if (res.data?.error) throw new Error(res.data.error);
      return res.data;
    },

    async getSettings() {
      return { buyers: ok(await sb.from('buyers').select('*').order('name')), profiles: ok(await sb.from('profiles').select('*').order('name')) };
    },
    /** the day a shipment week opens on (0 = Sunday … 6 = Saturday), one setting for everyone; Monday when not set or the table is not there yet */
    async getWeekStart() {
      const res = await sb.from('app_settings').select('value').eq('key', 'ship_week_start').maybeSingle();
      if (res.error) { if (/app_settings/.test(res.error.message ?? '')) return 1; ok(res); }
      return cleanWeekStart(res.data?.value);
    },
    /** the item types with their fabric lead days (Settings › Item types); the default list when not set or the table is not there yet */
    async getItemTypes() {
      const res = await sb.from('app_settings').select('value').eq('key', 'item_types').maybeSingle();
      if (res.error) { if (/app_settings/.test(res.error.message ?? '')) return DEFAULT_ITEMS; ok(res); }
      return cleanItems(res.data?.value);
    },
    async saveItemTypes(list) { ok(await sb.from('app_settings').upsert({ key: 'item_types', value: cleanItems(list) }, { onConflict: 'key' })); },
    async saveWeekStart(n) { ok(await sb.from('app_settings').upsert({ key: 'ship_week_start', value: cleanWeekStart(n) }, { onConflict: 'key' })); },
    async saveBuyer(b) { ok(await sb.from('buyers').update({ last_country: b.last_country, address_map: b.address_map }).eq('id', b.id)); },
    async saveStyleAllowances(styleId, cut, sew) { ok(await sb.from('styles').update({ cut_pct: cut, sew_pct: sew }).eq('id', styleId)); },

    async getMatchContext() {
      const sos = ok(await sb.from('sales_orders').select('id, so_no, styles(id, sap_name, fabrics(id, material)), style_aliases(source, alias, style_id)').eq('status', 'active'));
      return { orders: sos.map((so) => ({ soNo: so.so_no, soId: so.id,
        styles: so.styles.map((s) => ({ id: s.id, sapName: s.sap_name })),
        aliases: so.style_aliases.map((a) => ({ source: a.source, alias: a.alias, styleId: a.style_id })),
        fabrics: so.styles.flatMap((s) => s.fabrics.map((f) => ({ id: f.id, styleId: s.id, material: f.material }))) })) };
    },
    async listProgress(styleIds) {
      const out = [];
      for (const part of chunks(styleIds, 100)) out.push(...ok(await sb.from('daily_progress').select('*').in('style_id', part)));
      return out;
    },
    /** SAP consumption (BOM): every saved row; [] when the table is not in the database yet */
    async listConsumption() {
      const res = await sb.from('sap_consumption').select('*');
      if (res.error && /sap_consumption/.test(res.error.message ?? '')) return [];
      return ok(res);
    },
    /** replaces the SAP consumption of the styles in `rows` */
    async saveConsumption(rows) {
      const styles = [...new Set(rows.map((r) => r.styleName))];
      const missing = (e) => { if (/sap_consumption/.test(e.message)) throw new Error('The SAP consumption table is not in the database yet: run supabase/updates/2026-12-13-sap-consumption.sql in the Supabase SQL Editor.'); throw e; };
      try { for (const part of chunks(styles, 100)) ok(await sb.from('sap_consumption').delete().in('style_name', part)); } catch (e) { missing(e); }
      const out = rows.map((r) => ({ style_name: r.styleName, material: r.material, description: r.description, unit: r.unit, qty_per_dozen: r.qtyPerDozen }));
      for (const part of chunks(out)) ok(await sb.from('sap_consumption').insert(part));
      return { styles: styles.length, lines: out.length };
    },
    /** Every fabric receipt with posting date between from and to (inclusive), with its SO, style and fabric. */
    async listReceipts(from, to) {
      const out = [];
      for (let start = 0; ; start += 1000) {
        const part = ok(await sb.from('fabric_receipts')
          .select('posting_date, batch, movement, qty, fabric:fabrics(material, description, color_code, unit, style:styles(sap_name, so:sales_orders(so_no)))')
          .gte('posting_date', from).lte('posting_date', to).order('posting_date', { ascending: false }).order('id').range(start, start + 999));
        out.push(...part);
        if (part.length < 1000) break;
      }
      return out.map((r) => ({ date: r.posting_date, soNo: r.fabric?.style?.so?.so_no ?? '', style: r.fabric?.style?.sap_name ?? '', material: r.fabric?.material ?? '',
        description: r.fabric?.description ?? '', color: r.fabric?.color_code ?? '', unit: r.fabric?.unit ?? '', batch: r.batch ?? '', movement: r.movement ?? '', qty: Number(r.qty) || 0 }));
    },
    async saveReceipts(rows) {
      const pairs = [...new Set(rows.map((r) => `${r.fabric_id}|${r.posting_date}`))];
      for (const pair of pairs) {
        const [fabricId, day] = pair.split('|');
        ok(await sb.from('fabric_receipts').delete().eq('fabric_id', fabricId).eq('posting_date', day));
      }
      for (const part of chunks(rows)) ok(await sb.from('fabric_receipts').insert(part));
    },
    async saveProgress(rows) {
      // merge parts with what is already stored for that day, then upsert only the given figures
      const existing = rows.length ? await this.listProgress([...new Set(rows.map((r) => r.style_id))]) : [];
      const prev = new Map(existing.map((r) => [`${r.style_id}|${r.color_code}|${r.day}`, r]));
      for (const r of rows) {
        const p = prev.get(`${r.style_id}|${r.color_code}|${r.day}`);
        ok(await sb.from('daily_progress').upsert({ ...r, parts: { ...(p?.parts ?? {}), ...(r.parts ?? {}) } }, { onConflict: 'style_id,color_code,day' }));
      }
    },
    async saveAlias(soId, source, alias, styleId) {
      ok(await sb.from('style_aliases').upsert({ so_id: soId, source, alias, style_id: styleId }, { onConflict: 'so_id,source,alias' }));
    },
    async setSewInput(styleId, colorCode, day, value, source) {
      ok(await sb.from('daily_progress').upsert({ style_id: styleId, color_code: colorCode, day, sew_input: value, sew_source: source }, { onConflict: 'style_id,color_code,day' }));
    },

    // ───── Phase 3: archive / restore ─────
    async exportOrderRaw(soNo) {
      const selectIn = async (table, col, ids) => {
        const out = [];
        for (const part of chunks([...ids], 150)) out.push(...ok(await sb.from(table).select('*').in(col, part)));
        return out;
      };
      const [so] = ok(await sb.from('sales_orders').select('*, buyer:buyers(name)').eq('so_no', soNo));
      if (!so) throw new Error(`SO ${soNo} not found`);
      const { buyer, ...soRow } = so;
      const styles = ok(await sb.from('styles').select('*').eq('so_id', so.id));
      const sIds = styles.map((x) => x.id);
      const fabrics = await selectIn('fabrics', 'style_id', sIds);
      const pos = await selectIn('pos', 'style_id', sIds);
      const poItems = await selectIn('po_items', 'po_id', pos.map((x) => x.id));
      const tables = {
        sales_orders: [soRow], styles, sap_lines: await selectIn('sap_lines', 'style_id', sIds), fabrics,
        fabric_receipts: await selectIn('fabric_receipts', 'fabric_id', fabrics.map((x) => x.id)),
        color_links: await selectIn('color_links', 'style_id', sIds), daily_progress: await selectIn('daily_progress', 'style_id', sIds),
        pos, po_items: poItems, po_item_qty: await selectIn('po_item_qty', 'po_item_id', poItems.map((x) => x.id)),
        flags: ok(await sb.from('flags').select('*').eq('so_id', so.id)), style_aliases: ok(await sb.from('style_aliases').select('*').eq('so_id', so.id)),
      };
      return { tables, buyerName: buyer?.name ?? null };
    },
    async restoreOrderRaw(parsed) {
      const me = await this.currentProfile();
      if (!me?.is_admin) throw new Error('Only an admin can restore an order');
      if (ok(await sb.from('sales_orders').select('id').eq('so_no', parsed.soNo)).length) throw new Error(`SO ${parsed.soNo} already exists in the database`);
      const poNos = parsed.tables.pos.map((p) => p.po_no);
      const taken = poNos.length ? ok(await sb.from('pos').select('po_no').in('po_no', poNos)) : [];
      if (taken.length) throw new Error(`PO ${taken[0].po_no} already exists in the database (in another SO)`);
      const buyer = parsed.buyerName ? ok(await sb.from('buyers').select('id').eq('name', parsed.buyerName).maybeSingle()) : null;
      for (const t of RESTORE_TABLES) {
        const rows = parsed.tables[t].map((r) => (t === 'sales_orders' ? { ...r, buyer_id: buyer?.id ?? null } : r));
        await upsertRows(t, rows, 'id');
      }
      return { soNo: parsed.soNo };
    },
    async logArchive({ soNo, buyer, styles, totalQty, fileName }) {
      ok(await sb.from('archive_log').insert({ so_no: soNo, buyer, styles, total_qty: totalQty, file_name: fileName }));
    },
    async listArchived() {
      const rows = ok(await sb.from('archive_log').select('*').order('archived_at', { ascending: false }));
      const names = new Map(ok(await sb.from('profiles').select('user_id, name')).map((p) => [p.user_id, p.name]));
      return rows.map((r) => ({ ...r, archived_by_name: names.get(r.archived_by) ?? '' }));
    },
    async markRestored(soNo) {
      const [row] = ok(await sb.from('archive_log').select('id').eq('so_no', soNo).is('restored_at', null).order('archived_at', { ascending: false }).limit(1));
      if (row) ok(await sb.from('archive_log').update({ restored_at: new Date().toISOString() }).eq('id', row.id));
    },
    async setReadyManual(soNo, value) {
      const done = ok(await sb.from('sales_orders').update({ ready_manual: !!value }).eq('so_no', soNo).select('id'));
      if (!done.length) throw new Error('Only an admin can mark an order ready to archive');
    },
    async trimLog() { try { return Number(ok(await sb.rpc('trim_activity_log', { keep_days: 90 }))); } catch { return 0; } },   // update script not run yet = nothing to trim
    async getDatabaseSize() { return { bytes: Number(ok(await sb.rpc('database_size'))), limitBytes: 524288000 }; },
    // ───────── Shipments: buyer plan ─────────
    async saveBuyerPlan(fileName, lines) {
      const prev = (await selectAll(() => sb.from('shipment_plan_lines').select('*').is('removed_at', null).order('po_no').order('item_no').order('seq'))).map(rowToLine);
      const changes = diffPlans(prev, lines);
      const [upload] = ok(await sb.from('shipment_uploads').insert({ file_name: fileName, line_count: lines.length }).select());
      await upsertRows('shipment_plan_lines', lines.map((l) => lineToRow(l, upload.id)), 'po_no,item_no,seq');
      // lines the new file no longer has are marked removed (not deleted)
      ok(await sb.from('shipment_plan_lines').update({ removed_at: new Date().toISOString() }).is('removed_at', null).neq('last_upload_id', upload.id));
      const rows = changes.map((c) => ({ upload_id: upload.id, po_no: c.poNo, item_no: c.itemNo, seq: c.seq, field: c.field, old_value: c.oldValue, new_value: c.newValue }));
      for (const part of chunks(rows)) ok(await sb.from('shipment_changes').insert(part));
      return { uploadId: upload.id, changes };
    },
    /** POs uploaded by mistake: their buyer-plan lines are taken off the Shipments file (marked removed, not deleted); returns the stamp for Undo */
    async removePlanPos(poNos) {
      const stamp = new Date().toISOString();
      let n = 0;
      for (const part of chunks(poNos.map(String), 100)) n += ok(await sb.from('shipment_plan_lines').update({ removed_at: stamp }).in('po_no', part).is('removed_at', null).select('po_no')).length;
      return { lines: n, stamp };
    },
    /** Undo of removePlanPos: only the lines removed at that same moment come back */
    async restorePlanPos(poNos, stamp) {
      let n = 0;
      for (const part of chunks(poNos.map(String), 100)) n += ok(await sb.from('shipment_plan_lines').update({ removed_at: null }).in('po_no', part).eq('removed_at', stamp).select('po_no')).length;
      return n;
    },
    async getShipmentPlan() {
      const [upload] = ok(await sb.from('shipment_uploads').select('*').order('uploaded_at', { ascending: false }).limit(1));
      const rows = await selectAll(() => sb.from('shipment_plan_lines').select('*').is('removed_at', null).order('po_no').order('item_no').order('seq'));
      const lines = rows.map(rowToLine).sort(byKey);
      // a wrong SO number in the file: match the line by its PO to the SO that has it (lib/soFix); never stops the plan from loading
      try {
        const known = new Set((await selectAll(() => sb.from('sales_orders').select('so_no'))).map((r) => r.so_no));
        const ask = unknownSoPos(lines, known);
        const poToSo = new Map();
        for (const part of chunks(ask, 100)) {
          for (const table of ['pos', 'sap_lines']) {
            for (const r of ok(await sb.from(table).select('po_no, styles!inner(sales_orders!inner(so_no))').in('po_no', part))) poToSo.set(r.po_no, r.styles.sales_orders.so_no);
          }
        }
        const fixed = fixSoNumbers(lines, known, poToSo);
        return { upload: upload ?? null, lines: fixed.lines, soFixes: fixed.fixes };
      } catch { return { upload: upload ?? null, lines, soFixes: [] }; }
    },
    /** new lines and Proposed IHOD moves of every upload since `since` (ISO, null = all), with the upload's date and file name */
    async listShipmentChanges(since) {
      const rows = await selectAll(() => {
        let qy = sb.from('shipment_changes').select('*, shipment_uploads!inner(uploaded_at, file_name)').in('field', ['added', 'proposedIhod']);
        if (since) qy = qy.gte('shipment_uploads.uploaded_at', since);
        return qy.order('id');
      });
      return rows.map((r) => ({ ...rowToChange(r), uploadedAt: r.shipment_uploads.uploaded_at, fileName: r.shipment_uploads.file_name }));
    },
    // ── pre-production (supabase/updates/2026-12-19-preproduction.sql): every style from the app + what the planner fills after the PP meeting ──
    async listPreproduction() {
      const [list, pp, pos] = await Promise.all([selectAll(() => sb.from('pp_style_list').select('*').order('so_no')), selectAll(() => sb.from('preproduction').select('*')),
        selectAll(() => sb.from('pos').select('style_id, style_no, season').order('id'))]);   // style no and season from the PO PDFs
      return { list, pp, pos };
    },
    /** many styles at once (import): full rows, 200 a call */
    async savePreproductionMany(rows) {
      for (let i = 0; i < rows.length; i += 200) {
        ok(await sb.from('preproduction').upsert(rows.slice(i, i + 200).map((r) => ({ style_id: r.styleId, ...cleanPp(r.values), updated_at: new Date().toISOString() })), { onConflict: 'style_id' }));
      }
    },
    async savePreproduction(styleId, values) {
      ok(await sb.from('preproduction').upsert({ style_id: styleId, ...cleanPp(values), updated_at: new Date().toISOString() }, { onConflict: 'style_id' }));
    },
    // ── planner weekly routine (supabase/updates/2026-12-18-routine.sql): own tasks, the team routine (admin), ticks per week ──
    async listRoutine() {
      const { data: { user } } = await sb.auth.getUser();
      const rows = ok(await sb.from('routine_tasks').select('*').order('sort').order('created_at'));
      const t = (r) => ({ id: r.id, title: r.title, days: r.days ?? [], time: r.time ?? '', screen: r.screen ?? '', note: r.note ?? '', sort: r.sort ?? 0 });
      return { mine: rows.filter((r) => r.owner === user?.id).map(t), team: rows.filter((r) => r.owner == null).map(t) };
    },
    async saveRoutineTask(task, { team = false } = {}) {
      const c = cleanTask(task);
      if (!c) throw new Error('A task needs a name and at least one working day.');
      if (task.id) return ok(await sb.from('routine_tasks').update(c).eq('id', task.id).select('id').single()).id;
      const row = { ...c, sort: task.sort ?? 0, ...(team ? { owner: null } : {}) };
      return ok(await sb.from('routine_tasks').insert(row).select('id').single()).id;
    },
    async deleteRoutineTask(id) { ok(await sb.from('routine_tasks').delete().eq('id', id)); },
    async copyTeamRoutine() {
      const team = ok(await sb.from('routine_tasks').select('*').is('owner', null).order('sort').order('created_at'));
      if (team.length) ok(await sb.from('routine_tasks').insert(team.map((x, i) => ({ title: x.title, days: x.days, time: x.time, screen: x.screen, note: x.note, sort: i }))));
      return team.length;
    },
    async listRoutineTicks(week) { return ok(await sb.from('routine_ticks').select('task_id, day').eq('week', week)).map((r) => ({ taskId: r.task_id, day: r.day })); },
    async setRoutineTick(taskId, week, day, on) {
      if (on) ok(await sb.from('routine_ticks').upsert({ task_id: taskId, week, day }, { onConflict: 'owner,task_id,week,day' }));
      else ok(await sb.from('routine_ticks').delete().eq('task_id', taskId).eq('week', week).eq('day', day));
    },
    async getShipmentChanges(uploadId) {
      return (await selectAll(() => sb.from('shipment_changes').select('*').eq('upload_id', uploadId).order('id'))).map(rowToChange);
    },
    async setStyleItemType(styleId, itemType) { ok(await sb.from('styles').update({ item_type: itemType }).eq('id', styleId)); },
    // Remove a fabric line (kept 15 days, see supabase/updates/2026-12-08-removed-fabrics.sql) and bring it back.
    async removeFabric(fabricId) { return ok(await sb.rpc('remove_fabric', { p_fabric_id: fabricId })); },
    async restoreFabric(removalId) { return ok(await sb.rpc('restore_fabric', { p_id: removalId })); },
    async listRemovedFabrics(soNo) {
      const since = new Date(Date.now() - 15 * 86400000).toISOString();
      const rows = ok(await sb.from('removed_fabrics').select('id, style_name, material, description, snapshot, removed_at, sales_orders!inner(so_no)')
        .eq('sales_orders.so_no', soNo).gte('removed_at', since).order('removed_at', { ascending: false }));
      return rows.map((r) => ({ id: r.id, styleName: r.style_name, material: r.material, description: r.description, unit: r.snapshot?.fabric?.unit ?? '', required: Number(r.snapshot?.fabric?.required ?? 0), removedAt: r.removed_at }));
    },
    // the delivery range typed on the Shipments sheet: from (first day) and to (last day, the one the risk rules use), on every fabric line behind the row
    async setFabricExpectedRange(fabricIds, from, to) { ok(await sb.from('fabrics').update({ expected_from: from || null, expected_delivery: to || null }).in('id', fabricIds)); },
    async setFabricExpectedDelivery(fabricId, isoDate) { ok(await sb.from('fabrics').update({ expected_delivery: isoDate || null }).eq('id', fabricId)); },
    // ───────── Sewing input notes: remarks per style + colour (week ''), ok / not-ok mark per shipment week ─────────
    async getSewingNotes() {
      const rows = await selectAll(() => sb.from('sewing_notes').select('*').order('style_id').order('color_code').order('week'));
      return rows.map((r) => ({ styleId: r.style_id, colorCode: r.color_code, week: r.week, remarks: r.remarks ?? '', mark: r.mark ?? null }));
    },
    async saveSewingNote(styleId, colorCode, week, values) {
      const patch = {};
      if ('remarks' in values) patch.remarks = values.remarks?.trim() ? values.remarks.trim() : null;
      if ('mark' in values) patch.mark = values.mark ?? null;
      const [row] = ok(await sb.from('sewing_notes').upsert({ style_id: styleId, color_code: colorCode, week: week ?? '', ...patch, updated_at: new Date().toISOString() }, { onConflict: 'style_id,color_code,week' }).select());
      if (row && !row.remarks && !row.mark) ok(await sb.from('sewing_notes').delete().eq('style_id', styleId).eq('color_code', colorCode).eq('week', week ?? ''));
    },
    // ───────── Sewing input per shipment line (Production screen): input, two remarks, ok / not ok ─────────
    async getSewingLines() {
      const rows = await selectAll(() => sb.from('sewing_line_notes').select('*').order('style_id').order('color_code').order('po_no').order('item_no'));
      return rows.map((r) => ({ styleId: r.style_id, colorCode: r.color_code, poNo: r.po_no, itemNo: r.item_no ?? '', sewInput: r.sew_input === null ? null : Number(r.sew_input), remarks1: r.remarks1 ?? '', remarks2: r.remarks2 ?? '', mark: r.mark ?? null }));
    },
    // lines: [{ poNo, itemNo }]; values: any of { sewInput, remarks1, remarks2, mark } (same values for every line given)
    async saveSewingLines(styleId, colorCode, lines, values) {
      const patch = {};
      if ('sewInput' in values) patch.sew_input = values.sewInput ?? null;
      for (const f of ['remarks1', 'remarks2']) if (f in values) patch[f] = values[f]?.trim() ? values[f].trim() : null;
      if ('mark' in values) patch.mark = values.mark ?? null;
      const at = new Date().toISOString();
      const rows = ok(await sb.from('sewing_line_notes').upsert(lines.map((l) => ({ style_id: styleId, color_code: colorCode, po_no: l.poNo, item_no: l.itemNo ?? '', ...patch, updated_at: at })), { onConflict: 'style_id,color_code,po_no,item_no' }).select());
      for (const r of rows) if (r.sew_input === null && !r.remarks1 && !r.remarks2 && !r.mark) ok(await sb.from('sewing_line_notes').delete().eq('style_id', styleId).eq('color_code', colorCode).eq('po_no', r.po_no).eq('item_no', r.item_no));
    },
    // one line each: [{ poNo, itemNo, sewInput }] (used the first time a line figure is typed, so the other lines keep their automatic figures)
    async saveSewingLineInputs(styleId, colorCode, list) {
      const at = new Date().toISOString();
      ok(await sb.from('sewing_line_notes').upsert(list.map((l) => ({ style_id: styleId, color_code: colorCode, po_no: l.poNo, item_no: l.itemNo ?? '', sew_input: l.sewInput, updated_at: at })), { onConflict: 'style_id,color_code,po_no,item_no' }));
    },
    // back to the automatic split for this colour (remarks and marks stay)
    async clearSewingLineInputs(styleId, colorCode) {
      ok(await sb.from('sewing_line_notes').update({ sew_input: null }).eq('style_id', styleId).eq('color_code', colorCode));
      ok(await sb.from('sewing_line_notes').delete().eq('style_id', styleId).eq('color_code', colorCode).is('sew_input', null).is('remarks1', null).is('remarks2', null).is('mark', null));
    },
    // ───────── Shipments: typed week-sheet values ─────────
    async getShipmentNotes() {
      const lines = await selectAll(() => sb.from('shipment_line_notes').select('*').order('po_no').order('item_no').order('seq'));
      const fabrics = await selectAll(() => sb.from('shipment_fabric_notes').select('*').order('po_no').order('item_no').order('seq').order('fabric_id'));
      return { lines: lines.map(noteRowToLine), fabrics: fabrics.map(noteRowToFabric) };
    },
    async saveLineNote(poNo, itemNo, seq, values) {
      ok(await sb.from('shipment_line_notes').upsert({ po_no: poNo, item_no: itemNo, seq, ...lineNoteValuesToRow(values), updated_at: new Date().toISOString() }, { onConflict: 'po_no,item_no,seq' }));
    },
    async saveFabricNote(poNo, itemNo, seq, fabricId, values) {
      const [row] = ok(await sb.from('shipment_fabric_notes').upsert({ po_no: poNo, item_no: itemNo, seq, fabric_id: fabricId, ...fabricNoteValuesToRow(values), updated_at: new Date().toISOString() }, { onConflict: 'po_no,item_no,seq,fabric_id' }).select());
      if (row && fabricRowIsEmpty(row)) ok(await sb.from('shipment_fabric_notes').delete().eq('po_no', poNo).eq('item_no', itemNo).eq('seq', seq).eq('fabric_id', fabricId));
    },
    async setMerchandiser(styleId, name) { ok(await sb.from('styles').update({ merchandiser: name || null }).eq('id', styleId)); },
    /** every app table, all rows, for the "Download full backup" button in Settings (owner, 10 Dec 2026). Missing tables are skipped. */
    async exportAllTables(tables, onTable) {
      const out = {};
      for (const t of tables) {
        onTable?.(t);
        try { out[t] = await selectAll(() => sb.from(t).select('*').order('id')); }
        catch { try { out[t] = await selectAll(() => sb.from(t).select('*')); } catch { /* not there: skip */ } }
      }
      return out;
    },
    // store stock (the store's daily running-stock file, Hugo Boss rows): the latest file only; remark = picked by hand (null = suggestion)
    async getStoreStock() {
      const rows = await selectAll(() => sb.from('store_stock').select('*').order('row_no'));
      return { reportDate: rows[0]?.report_date ?? null, fileName: rows[0]?.file_name ?? '', uploadedAt: rows[0]?.uploaded_at ?? null,
        rows: rows.map((r) => ({ id: r.id, rowNo: r.row_no, material: r.material, description: r.description ?? '', soNo: r.so_no ?? '', soItem: r.so_item ?? '',
          batch: r.batch ?? '', unit: r.unit ?? '', qty: Number(r.qty), style: r.style ?? '', remark: r.remark ?? null })) };
    },
    /** replaces the stored file with a new one; each row may carry remark (picked by hand, carried from the previous file) */
    async saveStoreStock({ reportDate, fileName, rows }) {
      ok(await sb.from('store_stock').delete().gte('id', 0));
      const out = rows.map((r) => ({ report_date: reportDate, file_name: fileName, row_no: r.rowNo, material: r.material, description: r.description, so_no: r.soNo,
        so_item: r.soItem, batch: r.batch, unit: r.unit, qty: r.qty, style: r.style, remark: r.remark ?? null }));
      for (const part of chunks(out, 500)) ok(await sb.from('store_stock').insert(part));
    },
    async setStoreRemark(id, remark) { ok(await sb.from('store_stock').update({ remark: remark || null }).eq('id', id)); },

    // ───────── Shipped file + forecast ─────────
    async saveShippedFile(fileName, rows) {
      const dates = [...new Set(rows.map((r) => r.shipDate))].sort();
      let replaced = 0;
      for (const part of chunks(dates, 100)) replaced += ok(await sb.from('shipped_qty').delete().in('ship_date', part).select('id')).length;
      const [upload] = ok(await sb.from('shipped_uploads').insert({ file_name: fileName, date_from: dates[0] ?? null, date_to: dates.at(-1) ?? null, row_count: rows.length }).select());
      for (const part of chunks(rows.map((r) => shippedRowToDb(r, upload.id)))) ok(await sb.from('shipped_qty').insert(part));
      return { uploadId: upload.id, added: rows.length, replaced };
    },
    async getShippedRows() {
      return (await selectAll(() => sb.from('shipped_qty').select('*').order('ship_date').order('po_no'))).map(shippedRowFromDb);
    },
    async getShippedMeta() {
      const uploads = ok(await sb.from('shipped_uploads').select('*').order('uploaded_at', { ascending: false }).limit(20)).map(uploadFromDb);
      const maps = Object.fromEntries(ok(await sb.from('shipped_column_maps').select('*')).map((m) => [m.signature, m.mapping]));
      const aliases = Object.fromEntries(ok(await sb.from('shipped_style_aliases').select('*')).map((a) => [a.file_style, a.style_name]));
      const corrections = Object.fromEntries(ok(await sb.from('forecast_corrections').select('*')).map((c) => [c.po_no, correctionFromDb(c)]));
      return { uploads, maps, aliases, corrections };
    },
    async saveShippedMap(signature, mapping) { ok(await sb.from('shipped_column_maps').upsert({ signature, mapping }, { onConflict: 'signature' })); },
    async saveShippedAlias(fileStyle, styleName) { ok(await sb.from('shipped_style_aliases').upsert({ file_style: fileStyle, style_name: styleName }, { onConflict: 'file_style' })); },
    async saveForecastCorrection(poNo, values) { ok(await sb.from('forecast_corrections').upsert({ ...correctionToDb(poNo, values), updated_at: new Date().toISOString() }, { onConflict: 'po_no' })); },
    async clearForecastCorrection(poNo) { ok(await sb.from('forecast_corrections').delete().eq('po_no', poNo)); },
    async getForecastColumns() {
      const columns = ok(await sb.from('forecast_columns').select('*').order('position')).map(columnFromDb);
      const cells = (await selectAll(() => sb.from('forecast_cells').select('*').order('column_id').order('style_name'))).map((c) => ({ columnId: c.column_id, styleName: c.style_name, value: c.value }));
      return { columns, cells };
    },
    async saveForecastColumn({ id, name, kind, formula = null }) {
      if (id) return columnFromDb(ok(await sb.from('forecast_columns').update({ name, kind, formula }).eq('id', id).select())[0]);
      const [last] = ok(await sb.from('forecast_columns').select('position').order('position', { ascending: false }).limit(1));
      return columnFromDb(ok(await sb.from('forecast_columns').insert({ name, kind, formula, position: (last?.position ?? 0) + 1 }).select())[0]);
    },
    async deleteForecastColumn(id) { ok(await sb.from('forecast_columns').delete().eq('id', id)); },
    async saveForecastCell(columnId, styleName, value) {
      if (value === '' || value === null || value === undefined) ok(await sb.from('forecast_cells').delete().eq('column_id', columnId).eq('style_name', styleName));
      else ok(await sb.from('forecast_cells').upsert({ column_id: columnId, style_name: styleName, value: String(value) }, { onConflict: 'column_id,style_name' }));
    },

    // ───────── Custom reports (supabase/updates/2026-12-22-custom-reports.sql): the database decides who sees and changes what ─────────
    /** every report this user may see (own, shared with them, all for an admin); { notReady: true } until the SQL update is run */
    async listReports() {
      const res = await sb.from('custom_reports').select('*');
      if (res.error) { if (reportsMissing(res.error)) return { notReady: true }; ok(res); }
      const names = new Map(ok(await sb.from('profiles').select('user_id, name')).map((p) => [p.user_id, p.name]));
      return { reports: [...res.data].sort(byStripOrder).map((r) => rowToReport(r, names)) };
    },
    /** new report (no id) or a change; with id + version, a report saved by someone else meanwhile throws code 'CHANGED' with .by = their name.
     *  `owner` (optional) moves the report to another owner: admins only, the database refuses anyone else. */
    async saveReport(input) {
      const clean = cleanReport(input);
      const names = async () => new Map(ok(await sb.from('profiles').select('user_id, name')).map((p) => [p.user_id, p.name]));
      const write = async (query) => {
        const res = await query;
        if (res.error) {
          if (res.error.code === '23505') throw duplicateTitleError(clean.title);
          if (reportsMissing(res.error)) throw new Error(REPORTS_NOT_READY);
          if (/row-level security/i.test(res.error.message)) throw new Error(input.id ? NOT_ALLOWED : NOT_BUILDER);
          ok(res);
        }
        return res.data;
      };
      if (!input.id) {
        if (!canBuild(await this.currentProfile())) throw new Error(NOT_BUILDER);
        const [row] = await write(sb.from('custom_reports').insert(clean).select('*'));
        return rowToReport(row, await names());
      }
      const patch = input.owner !== undefined ? { ...clean, owner: input.owner } : clean;
      let query = sb.from('custom_reports').update(patch).eq('id', input.id);
      if (input.version !== undefined && input.version !== null) query = query.eq('version', input.version);
      const rows = await write(query.select('*'));
      if (!rows.length) {   // nothing changed: someone saved it in between, it is gone, or this user may not change it
        const now = ok(await sb.from('custom_reports').select('version, updated_by').eq('id', input.id).maybeSingle());
        if (!now) throw new Error('This report no longer exists: it was deleted.');
        if (input.version !== undefined && input.version !== null && now.version !== input.version) throw changedError((await names()).get(now.updated_by));
        throw new Error(NOT_ALLOWED);
      }
      return rowToReport(rows[0], await names());
    },
    async deleteReport(id) {
      const gone = ok(await sb.from('custom_reports').delete().eq('id', id).select('id'));
      if (!gone.length && ok(await sb.from('custom_reports').select('id').eq('id', id)).length) throw new Error('Only the report\'s owner or an admin can delete it.');
    },
    /** everyone who can be picked in the Share box: [{ id, name }] by name */
    async listUsersForSharing() {
      return ok(await sb.from('profiles').select('user_id, name').order('name')).map((p) => ({ id: p.user_id, name: p.name }));
    },
    /** may the signed-in user build reports? (admin, or ticked "Can build reports" and not read-only) */
    async canBuildReports() { return canBuild(await this.currentProfile()); },

    async getChangeLog(soNo) {
      const raw = await this.exportOrderRaw(soNo);
      const ids = RESTORE_TABLES.flatMap((t) => raw.tables[t].map((r) => String(r.id)));
      const out = [];
      for (const part of chunks(ids, 100)) out.push(...ok(await sb.from('activity_log').select('*').in('row_id', part)));
      return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    },

    async saveLineEdit(styleId, { poNo, colorLabel, field, value, reason }) {
      const bad = validateEdit(field, value);
      if (bad) throw new Error(bad);
      if (!String(reason ?? '').trim()) throw new Error('Give a reason for the change');
      await upsertRows('line_edits', [{ style_id: styleId, po_no: poNo, color_label: colorLabel, field, value: String(value).trim(), reason: String(reason).trim(), updated_at: new Date().toISOString() }], 'style_id,po_no,color_label,field');
    },
    async clearLineEdit(styleId, poNo, colorLabel, field) {
      ok(await sb.from('line_edits').delete().eq('style_id', styleId).eq('po_no', poNo).eq('color_label', colorLabel).eq('field', field));
    },

    async getCancelledPos(soNo) {
      const so = ok(await sb.from('sales_orders').select('id').eq('so_no', soNo).maybeSingle());
      if (!so) return [];
      return cancelledRows(so.id);
    },

    /** The buyer cancelled a PO: it is remembered for this SO (imports skip it), and its SAP lines, PO-PDF data and the planner's own notes on it are removed. Returns how many SAP lines went. */
    async cancelPo(soNo, poNo, reason = '') {
      const po = String(poNo ?? '').trim();
      if (!po) throw new Error('Which PO?');
      const so = ok(await sb.from('sales_orders').select('id').eq('so_no', soNo).maybeSingle());
      if (!so) throw new Error(`SO ${soNo} not found`);
      const styleIds = ok(await sb.from('styles').select('id').eq('so_id', so.id)).map((x) => x.id);
      try { await upsertRows('cancelled_pos', [{ so_id: so.id, po_no: po, reason: String(reason ?? '').trim() || null }], 'so_id,po_no'); }
      catch (e) { if (/cancelled_pos/.test(e?.message ?? '')) throw new Error(CANCELLED_SQL); throw e; }
      let removed = 0;
      if (styleIds.length) {
        removed = ok(await sb.from('sap_lines').delete().in('style_id', styleIds).eq('po_no', po).select('id')).length;
        ok(await sb.from('pos').delete().in('style_id', styleIds).eq('po_no', po));          // its items and quantities go with it
        ok(await sb.from('line_edits').delete().in('style_id', styleIds).eq('po_no', po));
        ok(await sb.from('sewing_line_notes').delete().in('style_id', styleIds).eq('po_no', po));
        ok(await sb.from('color_links').delete().in('style_id', styleIds).eq('target_kind', 'po').like('target_ref', `${po}|%`));
      }
      return removed;
    },

    /** Takes a PO off the cancelled list: the next SAP import brings its lines back. */
    async restoreCancelledPo(soNo, poNo) {
      const so = ok(await sb.from('sales_orders').select('id').eq('so_no', soNo).maybeSingle());
      if (!so) return;
      ok(await sb.from('cancelled_pos').delete().eq('so_id', so.id).eq('po_no', String(poNo ?? '').trim()));
    },

    async deleteOrder(soNo) {
      const deleted = ok(await sb.from('sales_orders').delete().eq('so_no', soNo).select('id'));
      if (!deleted.length) throw new Error('Only an admin can delete an order');
    },
  };
}
