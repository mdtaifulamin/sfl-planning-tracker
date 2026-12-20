// dbDemo.js — the "demo mode" data store: same functions as dbSupabase.js, kept in browser memory
// (and in localStorage when available). Used when src/config.js has no Supabase URL, and by tests.
// Anyone can sign in; data stays on this one computer. Depends on: lib/checks (flagKey), lib/customReports/storeRules (custom reports,
// with the same who-sees-what rules as the database).

import { flagsOf, checkNewUser, checkPassword } from '../lib/userRoles.js';
import { cleanTabAccess } from '../lib/tabGroups.js';
import { applyLineEdits, validateEdit } from '../lib/lineEdits.js';
import { isCommonItem } from '../lib/commonItems.js';
import { cancelledSet, withoutCancelled } from '../lib/cancelledPos.js';
import { flagKey } from '../lib/checks.js';

const uid = () => (globalThis.crypto?.randomUUID?.() ?? `id-${Math.random().toString(36).slice(2)}${Date.now()}`);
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

const STORE_KEY = 'planning-tracker-demo';

function emptyData() {
  return {
    buyers: [{ id: uid(), name: 'HUGO BOSS', last_country: 'Germany', address_map: {} }],
    sales_orders: [], styles: [], sap_lines: [], fabrics: [], pos: [], po_items: [], po_item_qty: [],
    color_links: [], flags: [], profiles: [], style_aliases: [], fabric_receipts: [], daily_progress: [], archive_log: [],
    shipment_uploads: [], shipment_plan_lines: [], shipment_changes: [], shipment_line_notes: [], shipment_fabric_notes: [], sewing_notes: [], sewing_line_notes: [],
    shipped_uploads: [], shipped_qty: [], shipped_column_maps: {}, shipped_style_aliases: {}, forecast_corrections: {}, forecast_columns: [], forecast_cells: [], removed_fabrics: [],
    custom_reports: [], cancelled_pos: [],
  };
}

/** @param {{admin?:boolean, persist?:boolean}} [opts] */
const styleKey = (n) => String(n ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
export function createDemoDb({ admin = true, persist = false } = {}) {
  let data = emptyData();
  if (persist) {
    try { const saved = localStorage.getItem(STORE_KEY); if (saved) data = JSON.parse(saved); } catch { /* no storage */ }
  }
  let user = null;
  const USER_KEY = `${STORE_KEY}-user`;
  if (persist) { try { const id = sessionStorage.getItem(USER_KEY); user = data.profiles.find((p) => p.user_id === id) ?? null; } catch { /* no storage */ } }
  const rememberUser = () => { if (persist) { try { if (user) sessionStorage.setItem(USER_KEY, user.user_id); else sessionStorage.removeItem(USER_KEY); } catch { /* ignore */ } } };
  const save = () => { if (persist) { try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch { /* ignore */ } } };
  const stamp = (row) => Object.assign(row, { updated_by: user?.user_id ?? null, updated_at: new Date().toISOString() });
  const need = () => { if (!user) throw new Error('Please sign in'); };
  /** insert or update the row matching `match`, returns the stored row */
  const upsert = (table, match, values) => {
    let row = data[table].find((r) => Object.entries(match).every(([k, v]) => r[k] === v));
    if (row) Object.assign(row, values); else { row = { id: uid(), ...match, ...values }; data[table].push(row); }
    return stamp(row);
  };
  const soByNo = (soNo) => data.sales_orders.find((s) => s.so_no === soNo);
  // custom reports are read again from this browser's storage before each report call, so two open tabs see each other's saves
  // (the "changed by X" check works across tabs, as it does with the real database)
  const freshReports = () => {
    if (!persist) return;
    try { const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null'); if (Array.isArray(saved?.custom_reports)) data.custom_reports = saved.custom_reports; } catch { /* no storage */ }
  };

  const api = {
    mode: 'demo',
    async signIn(email) {
      user = data.profiles.find((p) => p.email === email || p.name === email);
      if (!user) { user = { user_id: uid(), name: email, is_admin: admin, tab_access: null }; data.profiles.push(user); }
      save(); rememberUser();
      return { user };
    },
    async signOut() { user = null; rememberUser(); },
    async currentProfile() { return user; },

    async listOrders() {
      need();
      return data.sales_orders.map((so) => {
        const styles = data.styles.filter((s) => s.so_id === so.id);
        const sIds = new Set(styles.map((s) => s.id));
        const poIds = new Set(data.pos.filter((p) => sIds.has(p.style_id)).map((p) => p.id));
        const ihods = data.po_items.filter((i) => poIds.has(i.po_id)).map((i) => i.ihod).filter(Boolean).sort();
        return {
          id: so.id, so_no: so.so_no, status: so.status,
          buyer: data.buyers.find((b) => b.id === so.buyer_id)?.name ?? '',
          styles: styles.map((s) => s.sap_name).sort().join(', '),
          // PDF first: saved PO quantities, SAP only for POs without a PDF (same rule as the Supabase view)
          total_qty: (() => {
            const itemIds = new Set(data.po_items.filter((i) => poIds.has(i.po_id)).map((i) => i.id));
            const pdfPos = new Set(data.pos.filter((p) => data.po_items.some((i) => i.po_id === p.id)).map((p) => p.po_no));
            return data.po_item_qty.filter((q) => itemIds.has(q.po_item_id)).reduce((t, q) => t + Number(q.qty), 0)
              + data.sap_lines.filter((l) => sIds.has(l.style_id) && !pdfPos.has(l.po_no)).reduce((t, l) => t + (l.qty ?? 0), 0);
          })(),
          nearest_ihod: ihods[0] ?? null,
          open_flags: data.flags.filter((f) => f.so_id === so.id && !f.checked).length,
          // latest PO-PDF ship date, ignoring cancelled items (all quantities 0)
          last_ihod: data.po_items.filter((i) => poIds.has(i.po_id) && data.po_item_qty.some((q) => q.po_item_id === i.id && Number(q.qty) > 0))
            .map((i) => i.ihod).filter(Boolean).sort().at(-1) ?? null,
          pos_without_pdf: new Set(data.sap_lines.filter((l) => sIds.has(l.style_id)
            && !data.pos.some((p) => p.po_no === l.po_no && data.po_items.some((i) => i.po_id === p.id))).map((l) => l.po_no)).size,
          ready_manual: !!so.ready_manual,
        };
      });
    },

    async getOrder(soNo) {
      need();
      const so = soByNo(soNo);
      if (!so) return null;
      const clone = (x) => JSON.parse(JSON.stringify(x));
      return clone({
        ...so,
        buyer: data.buyers.find((b) => b.id === so.buyer_id) ?? null,
        flags: data.flags.filter((f) => f.so_id === so.id),
        styles: data.styles.filter((s) => s.so_id === so.id).map((s) => ({
          ...s,
          line_edits: (data.line_edits ?? []).filter((e) => e.style_id === s.id),
          sap_lines: applyLineEdits(data.sap_lines.filter((l) => l.style_id === s.id), (data.line_edits ?? []).filter((e) => e.style_id === s.id)),
          fabrics: data.fabrics.filter((f) => f.style_id === s.id && !isCommonItem(f.description)).map((f) => ({ ...f, fabric_receipts: (data.fabric_receipts ?? []).filter((r) => r.fabric_id === f.id) })),
          daily_progress: (data.daily_progress ?? []).filter((p) => p.style_id === s.id),
          sap_consumption: (data.sap_consumption ?? []).filter((c) => styleKey(c.style_name) === styleKey(s.sap_name)),
          color_links: data.color_links.filter((c) => c.style_id === s.id),
          pos: data.pos.filter((p) => p.style_id === s.id).map((p) => ({
            ...p,
            po_items: data.po_items.filter((i) => i.po_id === p.id).map((i) => ({
              ...i, po_item_qty: data.po_item_qty.filter((q) => q.po_item_id === i.id),
            })),
          })),
        })),
      });
    },

    async saveImport(group, buyerName = 'HUGO BOSS') {
      need();
      const buyer = data.buyers.find((b) => b.name === buyerName);
      const so = upsert('sales_orders', { so_no: group.so }, { buyer_id: buyer?.id ?? null, status: soByNo(group.so)?.status ?? 'active' });
      // POs cancelled on this SO stay off it, even when the SAP files still list them
      const cancelled = cancelledSet((data.cancelled_pos ?? []).filter((c) => c.so_id === so.id));
      for (const st of group.styles) {
        const style = upsert('styles', { so_id: so.id, sap_name: st.sapName }, {});
        if (style.cut_pct === undefined) Object.assign(style, { cut_pct: 4, sew_pct: 3 });
        const lines = withoutCancelled(st.lines, cancelled);
        const keep = new Set(lines.map((l) => l.sap_item));
        data.sap_lines = data.sap_lines.filter((l) => l.style_id !== style.id || keep.has(l.sap_item));
        for (const l of lines) upsert('sap_lines', { style_id: style.id, sap_item: l.sap_item }, { ...l });
        for (const f of st.fabrics) {
          // SAP's excess fills a new fabric line once; the planner's own excess is never overwritten.
          const isNew = !data.fabrics.some((x) => x.style_id === style.id && x.material === f.material);
          const { excess, ...rest } = f;
          const row = upsert('fabrics', { style_id: style.id, material: f.material }, isNew ? { ...f } : rest);
          if (row.leftover === undefined) row.leftover = 0;
        }
      }
      save();
      return so.id;
    },

    async savePo(styleId, rows) {
      need();
      const po = upsert('pos', { po_no: rows.po.po_no }, { ...rows.po, style_id: styleId });
      // items / cells the buyer removed from the PO are removed here too
      const keepItems = new Set(rows.items.map((i) => i.item_no));
      const dropItems = new Set(data.po_items.filter((i) => i.po_id === po.id && !keepItems.has(i.item_no)).map((i) => i.id));
      data.po_item_qty = data.po_item_qty.filter((q) => !dropItems.has(q.po_item_id));
      data.po_items = data.po_items.filter((i) => !dropItems.has(i.id));
      for (const it of rows.items) {
        const { qty, ...itemValues } = it;
        const item = upsert('po_items', { po_id: po.id, item_no: it.item_no }, itemValues);
        if (item.priority === undefined) item.priority = null;
        const keepCells = new Set(qty.map((q) => `${q.color_code}|${q.size}`));
        data.po_item_qty = data.po_item_qty.filter((q) => q.po_item_id !== item.id || keepCells.has(`${q.color_code}|${q.size}`));
        for (const q of qty) upsert('po_item_qty', { po_item_id: item.id, color_code: q.color_code, size: q.size }, { ...q });
      }
      save();
      return po.id;
    },

    async saveColorLinks(styleId, links) {
      need();
      data.color_links = data.color_links.filter((c) => c.style_id !== styleId);
      for (const l of links) {
        data.color_links.push(stamp({ id: uid(), style_id: styleId, sap_color_code: l.sapColorCode,
          target_kind: l.targetKind, target_ref: l.targetId, auto: !!l.auto }));
      }
      save();
    },

    async setPriority(poItemId, priority) { need(); stamp(Object.assign(data.po_items.find((i) => i.id === poItemId), { priority })); save(); },
    async updateFabric(fabricId, values) { need(); stamp(Object.assign(data.fabrics.find((f) => f.id === fabricId), values)); save(); },

    async saveFlags(soId, flags) {
      need();
      const keys = new Set(flags.map(flagKey));
      data.flags = data.flags.filter((f) => f.so_id !== soId || keys.has(f.flag_key));
      for (const f of flags) upsert('flags', { so_id: soId, flag_key: flagKey(f) }, { kind: f.kind, detail: f });
      for (const f of data.flags) if (f.checked === undefined) Object.assign(f, { checked: false, note: null });
      save();
    },
    async setFlagsChecked(flagIds, checked, note) {
      need();
      for (const f of data.flags) if (flagIds.includes(f.id)) stamp(Object.assign(f, { checked, note }));
      save();
    },
    async setFlagChecked(flagId, checked, note) { need(); stamp(Object.assign(data.flags.find((f) => f.id === flagId), { checked, note })); save(); },

    async adminUser(action, payload) {
      need();
      if (!user.is_admin) throw new Error('Only an admin can manage users.');
      if (action === 'create') {
        const bad = checkNewUser(payload); if (bad) throw new Error(bad);
        const email = payload.email.trim().toLowerCase();
        if (data.profiles.some((p) => p.email === email || p.name === email)) throw new Error('A user with this email already exists.');
        const p = { user_id: uid(), name: payload.name?.trim() || email, email, ...flagsOf(payload.role), tab_access: cleanTabAccess(payload.tab_access), password: payload.password };   // tab_access null = follow the role
        data.profiles.push(p); save(); return { ok: true, userId: p.user_id };
      }
      const target = data.profiles.find((p) => p.user_id === payload.userId);
      if (!target) throw new Error('User not found.');
      if (action === 'setPassword') { const bad = checkPassword(payload.password); if (bad) throw new Error(bad); target.password = payload.password; }
      else if (action === 'setRole' || action === 'set-role') {   // role and/or can_build ("Can build reports") and/or tab_access (null = same as role), like the admin-users function
        const hasRole = payload.role !== undefined && payload.role !== null;
        const hasAccess = payload.tab_access !== undefined;
        if (hasRole && !['admin', 'editor', 'viewer'].includes(payload.role)) throw new Error('Choose a role.');
        if (!hasRole && !hasAccess && typeof payload.can_build !== 'boolean') throw new Error('Choose a role.');
        const access = hasAccess ? cleanTabAccess(payload.tab_access) : undefined;   // throws in plain words for an unknown group or level
        if (hasRole && target.user_id === user.user_id && payload.role !== 'admin') throw new Error('You cannot take your own admin rights away. Ask another admin.');
        if (hasRole) Object.assign(target, flagsOf(payload.role));
        if (typeof payload.can_build === 'boolean') target.can_build_reports = payload.can_build;
        if (hasAccess) target.tab_access = access;
      } else if (action === 'remove') {
        if (target.user_id === user.user_id) throw new Error('You cannot remove yourself.');
        data.profiles = data.profiles.filter((p) => p !== target);
      } else throw new Error('Unknown action.');
      save(); return { ok: true };
    },
    async getSettings() { need(); return JSON.parse(JSON.stringify({ buyers: data.buyers, profiles: data.profiles.map(({ password, ...p }) => p) })); },
    async getWeekStart() { need(); return cleanWeekStart(data.app_settings?.ship_week_start); },
    async getItemTypes() { need(); return cleanItems(data.app_settings?.item_types); },
    async saveItemTypes(list) { need(); if (!user.is_admin) throw new Error('Only an admin can change the item types.'); data.app_settings = { ...(data.app_settings ?? {}), item_types: cleanItems(list) }; save(); },
    async saveWeekStart(n) { need(); data.app_settings = { ...(data.app_settings ?? {}), ship_week_start: cleanWeekStart(n) }; save(); },
    async saveBuyer(b) { need(); stamp(Object.assign(data.buyers.find((x) => x.id === b.id), { last_country: b.last_country, address_map: b.address_map })); save(); },
    async saveStyleAllowances(styleId, cut, sew) { need(); stamp(Object.assign(data.styles.find((s) => s.id === styleId), { cut_pct: cut, sew_pct: sew })); save(); },

    async getMatchContext() {
      need();
      return { orders: data.sales_orders.map((so) => {
        const styles = data.styles.filter((s) => s.so_id === so.id);
        const ids = new Set(styles.map((s) => s.id));
        return { soNo: so.so_no, soId: so.id, styles: styles.map((s) => ({ id: s.id, sapName: s.sap_name })),
          aliases: (data.style_aliases ?? []).filter((a) => a.so_id === so.id).map((a) => ({ source: a.source, alias: a.alias, styleId: a.style_id })),
          fabrics: data.fabrics.filter((f) => ids.has(f.style_id)).map((f) => ({ id: f.id, styleId: f.style_id, material: f.material })) };
      }) };
    },
    async listProgress(styleIds) {
      need();
      const ids = new Set(styleIds);
      return JSON.parse(JSON.stringify((data.daily_progress ?? []).filter((p) => ids.has(p.style_id))));
    },
    async listConsumption() {
      need();
      return JSON.parse(JSON.stringify(data.sap_consumption ?? []));
    },
    async saveConsumption(rows) {
      need();
      const styles = new Set(rows.map((r) => r.styleName));
      data.sap_consumption = (data.sap_consumption ?? []).filter((r) => !styles.has(r.style_name));
      for (const r of rows) data.sap_consumption.push(stamp({ style_name: r.styleName, material: r.material, description: r.description, unit: r.unit, qty_per_dozen: r.qtyPerDozen }));
      save();
      return { styles: styles.size, lines: rows.length };
    },
    async listReceipts(from, to) {
      need();
      const fab = new Map(data.fabrics.map((f) => [f.id, f])), sty = new Map(data.styles.map((x) => [x.id, x])), so = new Map(data.sales_orders.map((x) => [x.id, x]));
      return (data.fabric_receipts ?? []).filter((r) => r.posting_date >= from && r.posting_date <= to).map((r) => {
        const f = fab.get(r.fabric_id) ?? {}, st = sty.get(f.style_id) ?? {};
        return { date: r.posting_date, soNo: so.get(st.so_id)?.so_no ?? '', style: st.sap_name ?? '', material: f.material ?? '', description: f.description ?? '',
          color: f.color_code ?? '', unit: f.unit ?? '', batch: r.batch ?? '', movement: r.movement ?? '', qty: Number(r.qty) || 0 };
      });
    },
    async saveReceipts(rows) {
      need();
      data.fabric_receipts ??= [];
      const replace = new Set(rows.map((r) => `${r.fabric_id}|${r.posting_date}`));
      data.fabric_receipts = data.fabric_receipts.filter((r) => !replace.has(`${r.fabric_id}|${r.posting_date}`));
      for (const r of rows) data.fabric_receipts.push(stamp({ id: uid(), ...r }));
      save();
    },
    async saveProgress(rows) {
      need();
      data.daily_progress ??= [];
      for (const r of rows) {
        const row = upsert('daily_progress', { style_id: r.style_id, color_code: r.color_code, day: r.day }, {});
        Object.assign(row, { ...r, parts: { ...(row.parts ?? {}), ...(r.parts ?? {}) } });
      }
      save();
    },
    async saveAlias(soId, source, alias, styleId) {
      need();
      data.style_aliases ??= [];
      upsert('style_aliases', { so_id: soId, source, alias }, { style_id: styleId });
      save();
    },
    async setSewInput(styleId, colorCode, day, value, source) {
      need();
      data.daily_progress ??= [];
      const row = upsert('daily_progress', { style_id: styleId, color_code: colorCode, day }, { sew_input: value, sew_source: source });
      row.parts ??= {};
      save();
    },

    // ───── Phase 3: archive / restore ─────
    async exportOrderRaw(soNo) {
      need();
      const so = soByNo(soNo);
      if (!so) throw new Error(`SO ${soNo} not found`);
      const sIds = new Set(data.styles.filter((s) => s.so_id === so.id).map((s) => s.id));
      const poIds = new Set(data.pos.filter((p) => sIds.has(p.style_id)).map((p) => p.id));
      const itIds = new Set(data.po_items.filter((i) => poIds.has(i.po_id)).map((i) => i.id));
      const fIds = new Set(data.fabrics.filter((f) => sIds.has(f.style_id)).map((f) => f.id));
      const pick = {
        sales_orders: (r) => r.id === so.id, styles: (r) => r.so_id === so.id, sap_lines: (r) => sIds.has(r.style_id), fabrics: (r) => sIds.has(r.style_id),
        fabric_receipts: (r) => fIds.has(r.fabric_id), color_links: (r) => sIds.has(r.style_id), daily_progress: (r) => sIds.has(r.style_id),
        pos: (r) => sIds.has(r.style_id), po_items: (r) => poIds.has(r.po_id), po_item_qty: (r) => itIds.has(r.po_item_id),
        flags: (r) => r.so_id === so.id, style_aliases: (r) => r.so_id === so.id,
      };
      const tables = Object.fromEntries(RESTORE_TABLES.map((t) => [t, JSON.parse(JSON.stringify((data[t] ?? []).filter(pick[t])))]));
      return { tables, buyerName: data.buyers.find((b) => b.id === so.buyer_id)?.name ?? null };
    },
    async restoreOrderRaw(parsed) {
      need();
      if (!user.is_admin) throw new Error('Only an admin can restore an order');
      if (soByNo(parsed.soNo)) throw new Error(`SO ${parsed.soNo} already exists in the database`);
      const taken = parsed.tables.pos.find((p) => data.pos.some((x) => x.po_no === p.po_no));
      if (taken) throw new Error(`PO ${taken.po_no} already exists in the database (in another SO)`);
      const buyer = data.buyers.find((b) => b.name === parsed.buyerName);
      for (const t of RESTORE_TABLES) {
        data[t] ??= [];
        for (const row of parsed.tables[t]) {
          const copy = JSON.parse(JSON.stringify(row));
          if (t === 'sales_orders') copy.buyer_id = buyer?.id ?? null;
          data[t].push(copy);
        }
      }
      save();
      return { soNo: parsed.soNo };
    },
    async logArchive({ soNo, buyer, styles, totalQty, fileName }) {
      need();
      if (!user.is_admin) throw new Error('Only an admin can archive an order');
      data.archive_log ??= [];
      data.archive_log.push({ id: uid(), so_no: soNo, buyer, styles, total_qty: totalQty, file_name: fileName,
        archived_by: user.user_id, archived_by_name: user.name, archived_at: new Date().toISOString(), restored_at: null });
      save();
    },
    async listArchived() {
      need();
      return JSON.parse(JSON.stringify([...(data.archive_log ?? [])].reverse()));
    },
    async markRestored(soNo) {
      need();
      if (!user.is_admin) throw new Error('Only an admin can restore an order');
      const row = [...(data.archive_log ?? [])].reverse().find((l) => l.so_no === soNo && !l.restored_at);
      if (row) { row.restored_at = new Date().toISOString(); save(); }
    },
    async setReadyManual(soNo, value) {
      need();
      if (!user.is_admin) throw new Error('Only an admin can mark an order ready to archive');
      stamp(Object.assign(soByNo(soNo), { ready_manual: !!value }));
      save();
    },
    async trimLog() { need(); return 0; },
    async getDatabaseSize() { need(); return { bytes: JSON.stringify(data).length, limitBytes: 524288000 }; },
    async getChangeLog() { need(); return []; },

    // ───────── Shipments: buyer plan ─────────
    async saveBuyerPlan(fileName, lines) {
      need();
      for (const t of ['shipment_uploads', 'shipment_plan_lines', 'shipment_changes']) data[t] ??= [];
      const prev = data.shipment_plan_lines.filter((r) => !r.removed_at).map(rowToLine);
      const changes = diffPlans(prev, lines);
      const upload = { id: uid(), file_name: fileName, line_count: lines.length, uploaded_by: user.user_id, uploaded_at: new Date().toISOString() };
      data.shipment_uploads.push(upload);
      for (const l of lines) {
        const row = lineToRow(l, upload.id);
        const old = data.shipment_plan_lines.find((r) => r.po_no === row.po_no && r.item_no === row.item_no && r.seq === row.seq);
        if (old) Object.assign(old, row); else data.shipment_plan_lines.push(row);
      }
      const now = new Date().toISOString();
      for (const r of data.shipment_plan_lines) if (r.last_upload_id !== upload.id && !r.removed_at) r.removed_at = now;
      for (const c of changes) data.shipment_changes.push({ id: uid(), upload_id: upload.id, po_no: c.poNo, item_no: c.itemNo, seq: c.seq, field: c.field, old_value: c.oldValue, new_value: c.newValue });
      save();
      return { uploadId: upload.id, changes };
    },
    async getShipmentPlan() {
      need();
      const uploads = [...(data.shipment_uploads ?? [])].sort((a, b) => a.uploaded_at.localeCompare(b.uploaded_at));
      const all = (data.shipment_plan_lines ?? []).filter((r) => !r.removed_at).map(rowToLine).sort(byKey);
      // a wrong SO number in the file: match the line by its PO to the SO that has it (lib/soFix), like the database version
      const known = new Set(data.sales_orders.map((s) => s.so_no));
      const soOfStyle = (id) => data.sales_orders.find((so) => so.id === data.styles.find((s) => s.id === id)?.so_id)?.so_no;
      const ask = new Set(unknownSoPos(all, known));
      const poToSo = new Map([...data.pos, ...data.sap_lines].filter((r) => ask.has(r.po_no) && soOfStyle(r.style_id)).map((r) => [r.po_no, soOfStyle(r.style_id)]));
      const { lines, fixes } = fixSoNumbers(all, known, poToSo);
      return JSON.parse(JSON.stringify({ upload: uploads.at(-1) ?? null, lines, soFixes: fixes }));
    },
    /** POs uploaded by mistake: their buyer-plan lines are taken off the Shipments file (marked removed, not deleted); returns the stamp for Undo */
    async removePlanPos(poNos) {
      need(); if (user.read_only && !user.is_admin) throw new Error('Read only: you cannot delete POs.');
      const set = new Set(poNos.map(String)), stamp = new Date().toISOString();
      let n = 0;
      for (const r of data.shipment_plan_lines ?? []) if (set.has(String(r.po_no)) && !r.removed_at) { r.removed_at = stamp; n++; }
      save();
      return { lines: n, stamp };
    },
    /** Undo of removePlanPos: only the lines removed at that same moment come back */
    async restorePlanPos(poNos, stamp) {
      need();
      const set = new Set(poNos.map(String));
      let n = 0;
      for (const r of data.shipment_plan_lines ?? []) if (set.has(String(r.po_no)) && r.removed_at === stamp) { r.removed_at = null; n++; }
      save();
      return n;
    },
    async listShipmentChanges(since) {
      need();
      const up = new Map((data.shipment_uploads ?? []).map((u) => [u.id, u]));
      return (data.shipment_changes ?? []).filter((c) => ['added', 'proposedIhod'].includes(c.field) && up.has(c.upload_id) && (!since || up.get(c.upload_id).uploaded_at >= since))
        .map((c) => ({ ...rowToChange(c), uploadedAt: up.get(c.upload_id).uploaded_at, fileName: up.get(c.upload_id).file_name }));
    },
    async listPreproduction() {
      need();
      const list = data.styles.map((s) => {
        const so = data.sales_orders.find((o) => o.id === s.so_id);
        const lines = data.sap_lines.filter((l) => l.style_id === s.id);
        const dates = lines.map((l) => l.delivery_date).filter(Boolean).sort();
        return { style_id: s.id, so_no: so?.so_no, so_status: so?.status, buyer: data.buyers.find((b) => b.id === so?.buyer_id)?.name ?? null, sap_name: s.sap_name,
          boss_style_no: s.boss_style_no ?? null, season: s.season ?? null, item_type: s.item_type ?? 'Polo', order_qty: lines.reduce((t, l) => t + Number(l.qty || 0), 0),
          first_ship: dates[0] ?? null, last_ship: dates.at(-1) ?? null };
      }).filter((r) => r.so_no);
      return JSON.parse(JSON.stringify({ list, pp: data.preproduction ?? [], pos: data.pos.map((p) => ({ style_id: p.style_id, style_no: p.style_no ?? null, season: p.season ?? null })) }));
    },
    async savePreproductionMany(rows) { for (const r of rows) await this.savePreproduction(r.styleId, r.values); },
    async savePreproduction(styleId, values) {
      need();
      data.preproduction ??= [];
      const r = data.preproduction.find((p) => p.style_id === styleId);
      if (r) Object.assign(r, cleanPp(values)); else data.preproduction.push({ style_id: styleId, ...cleanPp(values) });
      save();
    },
    async listRoutine() {
      need();
      const rows = [...(data.routine_tasks ?? [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
      const t = (r) => ({ id: r.id, title: r.title, days: r.days, time: r.time, screen: r.screen, note: r.note, sort: r.sort ?? 0 });
      return JSON.parse(JSON.stringify({ mine: rows.filter((r) => r.owner === user.user_id).map(t), team: rows.filter((r) => r.owner == null).map(t) }));
    },
    async saveRoutineTask(task, { team = false } = {}) {
      need();
      const c = cleanTask(task);
      if (!c) throw new Error('A task needs a name and at least one working day.');
      data.routine_tasks ??= [];
      if (task.id) {
        const r = data.routine_tasks.find((x) => x.id === task.id && (x.owner === user.user_id || (x.owner == null && user.is_admin)));
        if (!r) throw new Error('Task not found.');
        Object.assign(r, c); save(); return r.id;
      }
      if (team && !user.is_admin) throw new Error('Only an admin can change the team routine.');
      const r = { id: uid(), owner: team ? null : user.user_id, ...c, sort: task.sort ?? 0 };
      data.routine_tasks.push(r); save(); return r.id;
    },
    async deleteRoutineTask(id) {
      need();
      const r = (data.routine_tasks ?? []).find((x) => x.id === id);
      if (r && (r.owner === user.user_id || (r.owner == null && user.is_admin))) {
        data.routine_tasks = data.routine_tasks.filter((x) => x.id !== id);
        data.routine_ticks = (data.routine_ticks ?? []).filter((k) => k.task_id !== id);
        save();
      }
    },
    async copyTeamRoutine() {
      need();
      const team = (data.routine_tasks ?? []).filter((r) => r.owner == null);
      data.routine_tasks ??= [];
      team.forEach((x, i) => data.routine_tasks.push({ ...x, id: uid(), owner: user.user_id, sort: i }));
      save(); return team.length;
    },
    async listRoutineTicks(week) {
      need();
      return (data.routine_ticks ?? []).filter((k) => k.owner === user.user_id && k.week === week).map((k) => ({ taskId: k.task_id, day: k.day }));
    },
    async setRoutineTick(taskId, week, day, on) {
      need();
      data.routine_ticks = (data.routine_ticks ?? []).filter((k) => !(k.owner === user.user_id && k.task_id === taskId && k.week === week && k.day === day));
      if (on) data.routine_ticks.push({ owner: user.user_id, task_id: taskId, week, day });
      save();
    },
    async getShipmentChanges(uploadId) {
      need();
      return (data.shipment_changes ?? []).filter((c) => c.upload_id === uploadId).map(rowToChange);
    },
    async setStyleItemType(styleId, itemType) { need(); stamp(Object.assign(data.styles.find((x) => x.id === styleId), { item_type: itemType })); save(); },
    // Remove a fabric line (kept 15 days) and bring it back, like the database functions of the same names.
    async removeFabric(fabricId) {
      need();
      const f = data.fabrics.find((x) => x.id === fabricId);
      if (!f) throw new Error('Fabric line not found');
      const style = data.styles.find((x) => x.id === f.style_id);
      const cutoff = Date.now() - 15 * 86400000;
      data.removed_fabrics = (data.removed_fabrics ?? []).filter((r) => Date.parse(r.removed_at) >= cutoff);
      const id = uid();
      data.removed_fabrics.push({ id, so_id: style.so_id, style_id: f.style_id, style_name: style.sap_name, material: f.material, description: f.description, removed_at: new Date().toISOString(),
        snapshot: JSON.parse(JSON.stringify({ fabric: f, receipts: data.fabric_receipts.filter((r) => r.fabric_id === fabricId), notes: (data.shipment_fabric_notes ?? []).filter((n) => n.fabric_id === fabricId) })) });
      data.fabrics = data.fabrics.filter((x) => x.id !== fabricId);
      data.fabric_receipts = data.fabric_receipts.filter((r) => r.fabric_id !== fabricId);
      data.shipment_fabric_notes = (data.shipment_fabric_notes ?? []).filter((n) => n.fabric_id !== fabricId);
      save();
      return id;
    },
    async restoreFabric(removalId) {
      need();
      const r = (data.removed_fabrics ?? []).find((x) => x.id === removalId && Date.parse(x.removed_at) >= Date.now() - 15 * 86400000);
      if (!r) throw new Error('Nothing to restore: already restored, or removed more than 15 days ago');
      if (!data.styles.some((s) => s.id === r.style_id)) throw new Error('The style of this fabric line no longer exists');
      if (data.fabrics.some((f) => f.style_id === r.style_id && f.material === r.snapshot.fabric.material)) throw new Error('A fabric line with this material is already in the style');
      data.fabrics.push(r.snapshot.fabric);
      data.fabric_receipts.push(...r.snapshot.receipts);
      (data.shipment_fabric_notes ??= []).push(...r.snapshot.notes);
      data.removed_fabrics = data.removed_fabrics.filter((x) => x.id !== removalId);
      save();
      return r.snapshot.fabric.id;
    },
    async listRemovedFabrics(soNo) {
      need();
      const so = soByNo(soNo);
      const since = Date.now() - 15 * 86400000;
      return JSON.parse(JSON.stringify((data.removed_fabrics ?? []).filter((r) => r.so_id === so?.id && Date.parse(r.removed_at) >= since)
        .sort((a, b) => b.removed_at.localeCompare(a.removed_at))
        .map((r) => ({ id: r.id, styleName: r.style_name, material: r.material, description: r.description, unit: r.snapshot.fabric.unit ?? '', required: Number(r.snapshot.fabric.required ?? 0), removedAt: r.removed_at }))));
    },
    async setFabricExpectedRange(fabricIds, from, to) { need(); for (const id of fabricIds) stamp(Object.assign(data.fabrics.find((f) => f.id === id), { expected_from: from || null, expected_delivery: to || null })); save(); },
    async setFabricExpectedDelivery(fabricId, isoDate) { need(); stamp(Object.assign(data.fabrics.find((f) => f.id === fabricId), { expected_delivery: isoDate || null })); save(); },

    // ───────── Sewing input notes: remarks per style + colour (week ''), ok / not-ok mark per shipment week ─────────
    async getSewingNotes() {
      need();
      return JSON.parse(JSON.stringify((data.sewing_notes ?? []).map((r) => ({ styleId: r.style_id, colorCode: r.color_code, week: r.week, remarks: r.remarks ?? '', mark: r.mark ?? null }))));
    },
    async saveSewingNote(styleId, colorCode, week, values) {
      need();
      const list = (data.sewing_notes ??= []);
      let row = list.find((r) => r.style_id === styleId && r.color_code === colorCode && r.week === (week ?? ''));
      if (!row) list.push(row = { style_id: styleId, color_code: colorCode, week: week ?? '', remarks: null, mark: null });
      if ('remarks' in values) row.remarks = values.remarks?.trim() ? values.remarks.trim() : null;
      if ('mark' in values) row.mark = values.mark ?? null;
      if (!row.remarks && !row.mark) list.splice(list.indexOf(row), 1);
      save();
    },
    // ───────── Sewing input per shipment line (Production screen) ─────────
    async getSewingLines() {
      need();
      return JSON.parse(JSON.stringify((data.sewing_line_notes ?? []).map((r) => ({ styleId: r.style_id, colorCode: r.color_code, poNo: r.po_no, itemNo: r.item_no ?? '', sewInput: r.sew_input ?? null, remarks1: r.remarks1 ?? '', remarks2: r.remarks2 ?? '', mark: r.mark ?? null }))));
    },
    async saveSewingLines(styleId, colorCode, lines, values) {
      need();
      const list = (data.sewing_line_notes ??= []);
      for (const l of lines) {
        let row = list.find((r) => r.style_id === styleId && r.color_code === colorCode && r.po_no === l.poNo && r.item_no === (l.itemNo ?? ''));
        if (!row) list.push(row = { style_id: styleId, color_code: colorCode, po_no: l.poNo, item_no: l.itemNo ?? '', sew_input: null, remarks1: null, remarks2: null, mark: null });
        if ('sewInput' in values) row.sew_input = values.sewInput ?? null;
        for (const f of ['remarks1', 'remarks2']) if (f in values) row[f] = values[f]?.trim() ? values[f].trim() : null;
        if ('mark' in values) row.mark = values.mark ?? null;
        if (row.sew_input === null && !row.remarks1 && !row.remarks2 && !row.mark) list.splice(list.indexOf(row), 1);
      }
      save();
    },
    async saveSewingLineInputs(styleId, colorCode, items) {
      need();
      const list = (data.sewing_line_notes ??= []);
      for (const l of items) {
        let row = list.find((r) => r.style_id === styleId && r.color_code === colorCode && r.po_no === l.poNo && r.item_no === (l.itemNo ?? ''));
        if (!row) list.push(row = { style_id: styleId, color_code: colorCode, po_no: l.poNo, item_no: l.itemNo ?? '', sew_input: null, remarks1: null, remarks2: null, mark: null });
        row.sew_input = l.sewInput;
      }
      save();
    },
    async clearSewingLineInputs(styleId, colorCode) {
      need();
      const list = (data.sewing_line_notes ??= []);
      for (const r of [...list]) if (r.style_id === styleId && r.color_code === colorCode) { r.sew_input = null; if (!r.remarks1 && !r.remarks2 && !r.mark) list.splice(list.indexOf(r), 1); }
      save();
    },
    // ───────── Shipments: typed week-sheet values ─────────
    async getShipmentNotes() {
      need();
      const lines = (data.shipment_line_notes ?? []).map(noteRowToLine).sort(byKey);
      const fabrics = (data.shipment_fabric_notes ?? []).map(noteRowToFabric).sort((a, b) => byKey(a, b) || a.fabricId.localeCompare(b.fabricId));
      return JSON.parse(JSON.stringify({ lines, fabrics }));
    },
    async saveLineNote(poNo, itemNo, seq, values) {
      need();
      data.shipment_line_notes ??= [];
      const match = { po_no: poNo, item_no: itemNo, seq };
      let row = data.shipment_line_notes.find((r) => r.po_no === poNo && r.item_no === itemNo && r.seq === seq);
      if (row) Object.assign(row, lineNoteValuesToRow(values)); else data.shipment_line_notes.push(row = { ...match, ...lineNoteValuesToRow(values) });
      save();
    },
    async exportAllTables(tables, onTable) {
      need();
      const out = {};
      for (const t of tables) { onTable?.(t); if (Array.isArray(data[t])) out[t] = JSON.parse(JSON.stringify(data[t])); }
      return out;
    },
    async getStoreStock() {
      need();
      const rows = [...(data.store_stock ?? [])].sort((a, b) => a.row_no - b.row_no);
      return { reportDate: rows[0]?.report_date ?? null, fileName: rows[0]?.file_name ?? '', uploadedAt: rows[0]?.uploaded_at ?? null,
        rows: rows.map((r) => ({ id: r.id, rowNo: r.row_no, material: r.material, description: r.description ?? '', soNo: r.so_no ?? '', soItem: r.so_item ?? '',
          batch: r.batch ?? '', unit: r.unit ?? '', qty: Number(r.qty), style: r.style ?? '', remark: r.remark ?? null })) };
    },
    async saveStoreStock({ reportDate, fileName, rows }) {
      need();
      const at = new Date().toISOString();
      data.store_stock = rows.map((r, i) => ({ id: i + 1, report_date: reportDate, file_name: fileName, row_no: r.rowNo, material: r.material, description: r.description, so_no: r.soNo,
        so_item: r.soItem, batch: r.batch, unit: r.unit, qty: r.qty, style: r.style, remark: r.remark ?? null, uploaded_at: at }));
      save();
    },
    async setStoreRemark(id, remark) {
      need();
      const r = (data.store_stock ?? []).find((x) => x.id === id);
      if (r) { r.remark = remark || null; save(); }
    },
    async saveFabricNote(poNo, itemNo, seq, fabricId, values) {
      need();
      data.shipment_fabric_notes ??= [];
      const list = data.shipment_fabric_notes;
      let row = list.find((r) => r.po_no === poNo && r.item_no === itemNo && r.seq === seq && r.fabric_id === fabricId);
      if (row) Object.assign(row, fabricNoteValuesToRow(values)); else list.push(row = { po_no: poNo, item_no: itemNo, seq, fabric_id: fabricId, ...fabricNoteValuesToRow(values) });
      if (fabricRowIsEmpty(row)) list.splice(list.indexOf(row), 1);
      save();
    },
    async setMerchandiser(styleId, name) { need(); stamp(Object.assign(data.styles.find((x) => x.id === styleId), { merchandiser: name || null })); save(); },

    // ───────── Shipped file + forecast ─────────
    async saveShippedFile(fileName, rows) {
      need();
      data.shipped_uploads ??= []; data.shipped_qty ??= [];
      const dates = new Set(rows.map((r) => r.shipDate));
      const before = data.shipped_qty.length;
      data.shipped_qty = data.shipped_qty.filter((r) => !dates.has(r.ship_date));
      const replaced = before - data.shipped_qty.length;
      const sorted = [...dates].sort();
      const upload = { id: uid(), file_name: fileName, date_from: sorted[0] ?? null, date_to: sorted.at(-1) ?? null, row_count: rows.length, uploaded_by: user.user_id, uploaded_at: new Date().toISOString() };
      data.shipped_uploads.push(upload);
      for (const r of rows) data.shipped_qty.push({ id: uid(), ...shippedRowToDb(r, upload.id) });
      save();
      return { uploadId: upload.id, added: rows.length, replaced };
    },
    async getShippedRows() {
      need();
      return (data.shipped_qty ?? []).map(shippedRowFromDb).sort((a, b) => a.shipDate.localeCompare(b.shipDate) || a.poNo.localeCompare(b.poNo));
    },
    async getShippedMeta() {
      need();
      const uploads = [...(data.shipped_uploads ?? [])].reverse().slice(0, 20).map(uploadFromDb); // newest first (they are stored in upload order)
      const corrections = Object.fromEntries(Object.entries(data.forecast_corrections ?? {}).map(([po, c]) => [po, correctionFromDb(c)]));
      return JSON.parse(JSON.stringify({ uploads, maps: data.shipped_column_maps ?? {}, aliases: data.shipped_style_aliases ?? {}, corrections }));
    },
    async saveShippedMap(signature, mapping) { need(); (data.shipped_column_maps ??= {})[signature] = { ...mapping }; save(); },
    async saveShippedAlias(fileStyle, styleName) { need(); (data.shipped_style_aliases ??= {})[fileStyle] = styleName; save(); },
    async saveForecastCorrection(poNo, values) { need(); (data.forecast_corrections ??= {})[poNo] = correctionToDb(poNo, values); save(); },
    async clearForecastCorrection(poNo) { need(); delete (data.forecast_corrections ??= {})[poNo]; save(); },
    async getForecastColumns() {
      need();
      const columns = [...(data.forecast_columns ?? [])].sort((a, b) => a.position - b.position).map(columnFromDb);
      const cells = (data.forecast_cells ?? []).map((c) => ({ columnId: c.column_id, styleName: c.style_name, value: c.value }));
      return JSON.parse(JSON.stringify({ columns, cells }));
    },
    async saveForecastColumn({ id, name, kind, formula = null }) {
      need();
      data.forecast_columns ??= [];
      let col = id ? data.forecast_columns.find((c) => c.id === id) : null;
      if (col) Object.assign(col, { name, kind, formula });
      else data.forecast_columns.push(col = { id: uid(), name, kind, formula, position: Math.max(0, ...data.forecast_columns.map((c) => c.position)) + 1 });
      save();
      return columnFromDb(col);
    },
    async deleteForecastColumn(id) {
      need();
      data.forecast_columns = (data.forecast_columns ?? []).filter((c) => c.id !== id);
      data.forecast_cells = (data.forecast_cells ?? []).filter((c) => c.column_id !== id);
      save();
    },
    async saveForecastCell(columnId, styleName, value) {
      need();
      data.forecast_cells ??= [];
      data.forecast_cells = data.forecast_cells.filter((c) => !(c.column_id === columnId && c.style_name === styleName));
      if (value !== '' && value !== null && value !== undefined) data.forecast_cells.push({ column_id: columnId, style_name: styleName, value: String(value) });
      save();
    },

    // ───────── Custom reports: same rules as supabase/updates/2026-12-22-custom-reports.sql (owner, shared with ≤ 50, admins) ─────────
    async listReports() {
      need(); freshReports();
      const names = new Map(data.profiles.map((p) => [p.user_id, p.name]));
      const mine = (data.custom_reports ?? []).filter((r) => r.owner === user.user_id || (r.shared_with ?? []).includes(user.user_id) || user.is_admin);
      return JSON.parse(JSON.stringify({ reports: [...mine].sort(byStripOrder).map((r) => rowToReport(r, names)) }));
    },
    async saveReport(input) {
      need(); freshReports();
      const clean = JSON.parse(JSON.stringify(cleanReport(input)));
      const list = (data.custom_reports ??= []);
      const names = () => new Map(data.profiles.map((p) => [p.user_id, p.name]));
      const at = new Date().toISOString();
      const clash = (owner, id) => list.some((r) => r.id !== id && r.tab === clean.tab && r.owner === owner && r.title === clean.title);
      if (!input.id) {
        if (!canBuild(user)) throw new Error(NOT_BUILDER);
        if (clash(user.user_id, null)) throw duplicateTitleError(clean.title);
        const row = { id: uid(), owner: user.user_id, sort: 0, ...clean, version: 1, updated_by: user.user_id, updated_at: at, created_at: at };
        list.push(row); save();
        return JSON.parse(JSON.stringify(rowToReport(row, names())));
      }
      const row = list.find((r) => r.id === input.id);
      const visible = row && (row.owner === user.user_id || (row.shared_with ?? []).includes(user.user_id) || user.is_admin);
      if (!visible) throw new Error('This report no longer exists: it was deleted.');
      if (input.version !== undefined && input.version !== null && row.version !== input.version) throw changedError(names().get(row.updated_by));
      if (!((row.owner === user.user_id && canBuild(user)) || user.is_admin)) throw new Error(NOT_ALLOWED);
      const owner = input.owner !== undefined ? input.owner : row.owner;
      if (owner !== row.owner && !user.is_admin) throw new Error('Only an admin can give a report to another owner.');
      if (clash(owner, row.id)) throw duplicateTitleError(clean.title);
      Object.assign(row, clean, { owner, version: row.version + 1, updated_by: user.user_id, updated_at: at });
      save();
      return JSON.parse(JSON.stringify(rowToReport(row, names())));
    },
    async deleteReport(id) {
      need(); freshReports();
      const row = (data.custom_reports ?? []).find((r) => r.id === id);
      if (!row) return;
      if (row.owner !== user.user_id && !user.is_admin) throw new Error('Only the report\'s owner or an admin can delete it.');
      data.custom_reports = data.custom_reports.filter((r) => r.id !== id);
      save();
    },
    async listUsersForSharing() {
      need();
      return data.profiles.map((p) => ({ id: p.user_id, name: p.name })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    },
    async canBuildReports() { need(); return canBuild(user); },

    async saveLineEdit(styleId, { poNo, colorLabel, field, value, reason }) {
      need();
      const bad = validateEdit(field, value);
      if (bad) throw new Error(bad);
      if (!String(reason ?? '').trim()) throw new Error('Give a reason for the change');
      const rows = (data.line_edits ??= []);
      const row = { style_id: styleId, po_no: poNo, color_label: colorLabel, field, value: String(value).trim(), reason: String(reason).trim(), updated_at: new Date().toISOString() };
      const i = rows.findIndex((e) => e.style_id === styleId && e.po_no === poNo && e.color_label === colorLabel && e.field === field);
      if (i >= 0) rows[i] = row; else rows.push(row);
      save();
    },
    async clearLineEdit(styleId, poNo, colorLabel, field) {
      need();
      data.line_edits = (data.line_edits ?? []).filter((e) => !(e.style_id === styleId && e.po_no === poNo && e.color_label === colorLabel && e.field === field));
      save();
    },

    async getCancelledPos(soNo) {
      need();
      const so = soByNo(soNo);
      if (!so) return [];
      return (data.cancelled_pos ?? []).filter((c) => c.so_id === so.id).map((c) => ({ po_no: c.po_no, reason: c.reason ?? null, updated_at: c.updated_at }))
        .sort((a, b) => a.po_no.localeCompare(b.po_no));
    },

    /** The buyer cancelled a PO: it is remembered for this SO (imports skip it), and its SAP lines, PO-PDF data and the planner's own notes on it are removed. Returns how many SAP lines went. */
    async cancelPo(soNo, poNo, reason = '') {
      need();
      const po = String(poNo ?? '').trim();
      if (!po) throw new Error('Which PO?');
      const so = soByNo(soNo);
      if (!so) throw new Error(`SO ${soNo} not found`);
      const sIds = new Set(data.styles.filter((s) => s.so_id === so.id).map((s) => s.id));
      data.cancelled_pos ??= [];
      upsert('cancelled_pos', { so_id: so.id, po_no: po }, { reason: String(reason ?? '').trim() || null });
      const before = data.sap_lines.length;
      data.sap_lines = data.sap_lines.filter((l) => !(sIds.has(l.style_id) && String(l.po_no ?? '').trim() === po));
      const poIds = new Set(data.pos.filter((p) => sIds.has(p.style_id) && p.po_no === po).map((p) => p.id));
      const itIds = new Set(data.po_items.filter((i) => poIds.has(i.po_id)).map((i) => i.id));
      data.po_item_qty = data.po_item_qty.filter((q) => !itIds.has(q.po_item_id));
      data.po_items = data.po_items.filter((i) => !poIds.has(i.po_id));
      data.pos = data.pos.filter((p) => !poIds.has(p.id));
      data.line_edits = (data.line_edits ?? []).filter((e) => !(sIds.has(e.style_id) && e.po_no === po));
      data.sewing_line_notes = (data.sewing_line_notes ?? []).filter((r) => !(sIds.has(r.style_id) && r.po_no === po));
      data.color_links = data.color_links.filter((c) => !(sIds.has(c.style_id) && c.target_kind === 'po' && String(c.target_ref).startsWith(`${po}|`)));
      save();
      return before - data.sap_lines.length;
    },

    /** Takes a PO off the cancelled list: the next SAP import brings its lines back. */
    async restoreCancelledPo(soNo, poNo) {
      need();
      const so = soByNo(soNo);
      if (!so) return;
      data.cancelled_pos = (data.cancelled_pos ?? []).filter((c) => !(c.so_id === so.id && c.po_no === String(poNo ?? '').trim()));
      save();
    },

    async deleteOrder(soNo) {
      need();
      if (!user.is_admin) throw new Error('Only an admin can delete an order');
      const so = soByNo(soNo);
      const sIds = new Set(data.styles.filter((s) => s.so_id === so.id).map((s) => s.id));
      const poIds = new Set(data.pos.filter((p) => sIds.has(p.style_id)).map((p) => p.id));
      const itIds = new Set(data.po_items.filter((i) => poIds.has(i.po_id)).map((i) => i.id));
      data.po_item_qty = data.po_item_qty.filter((q) => !itIds.has(q.po_item_id));
      data.po_items = data.po_items.filter((i) => !poIds.has(i.po_id));
      data.pos = data.pos.filter((p) => !sIds.has(p.style_id));
      const fIds = new Set(data.fabrics.filter((f) => sIds.has(f.style_id)).map((f) => f.id));
      data.fabric_receipts = (data.fabric_receipts ?? []).filter((r) => !fIds.has(r.fabric_id));
      data.removed_fabrics = (data.removed_fabrics ?? []).filter((r) => r.so_id !== so.id);
      for (const t of ['sap_lines', 'fabrics', 'color_links', 'daily_progress', 'line_edits', 'sewing_notes', 'sewing_line_notes']) data[t] = (data[t] ?? []).filter((r) => !sIds.has(r.style_id));
      data.style_aliases = (data.style_aliases ?? []).filter((a) => a.so_id !== so.id);
      data.styles = data.styles.filter((s) => !sIds.has(s.id));
      data.flags = data.flags.filter((f) => f.so_id !== so.id);
      data.cancelled_pos = (data.cancelled_pos ?? []).filter((c) => c.so_id !== so.id);
      data.sales_orders = data.sales_orders.filter((s) => s.id !== so.id);
      save();
    },
  };
  return api;
}
