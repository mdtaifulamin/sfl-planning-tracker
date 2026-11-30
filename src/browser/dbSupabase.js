// dbSupabase.js — the real shared data store: same functions as dbDemo.js, backed by Supabase.
// Every function maps to one or a few table calls; the database stamps who/when and logs changes.
// Depends on: vendor/supabase.umd.js (loaded by index.html as window.supabase), lib/checks. Used by: db.js.

import { flagKey } from '../lib/checks.js';

const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const chunks = (rows, n = 500) => Array.from({ length: Math.ceil(rows.length / n) }, (_, i) => rows.slice(i * n, i * n + n));

export function createSupabaseDb(url, key) {
  const sb = globalThis.supabase.createClient(url, key);
  let profile = null;

  const upsertRows = async (table, rows, onConflict) => {
    const out = [];
    for (const part of chunks(rows)) out.push(...ok(await sb.from(table).upsert(part, { onConflict }).select()));
    return out;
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
      const rows = ok(await sb.from('sales_orders')
        .select('*, buyer:buyers(*), flags(*), styles(*, sap_lines(*), fabrics(*, fabric_receipts(*)), color_links(*), daily_progress(*), pos(*, po_items(*, po_item_qty(*))))')
        .eq('so_no', soNo));
      return rows[0] ?? null;
    },

    async saveImport(group, buyerName = 'HUGO BOSS') {
      const buyer = ok(await sb.from('buyers').select('id').eq('name', buyerName).maybeSingle());
      const [so] = await upsertRows('sales_orders', [{ so_no: group.so, buyer_id: buyer?.id ?? null }], 'so_no');
      for (const st of group.styles) {
        const [style] = await upsertRows('styles', [{ so_id: so.id, sap_name: st.sapName }], 'so_id,sap_name');
        const existing = ok(await sb.from('sap_lines').select('id, sap_item').eq('style_id', style.id));
        const keep = new Set(st.lines.map((l) => l.sap_item));
        const gone = existing.filter((l) => !keep.has(l.sap_item)).map((l) => l.id);
        for (const part of chunks(gone)) ok(await sb.from('sap_lines').delete().in('id', part));
        await upsertRows('sap_lines', st.lines.map((l) => ({ ...l, style_id: style.id })), 'style_id,sap_item');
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

    async getSettings() {
      return { buyers: ok(await sb.from('buyers').select('*').order('name')), profiles: ok(await sb.from('profiles').select('*').order('name')) };
    },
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

    async deleteOrder(soNo) {
      const deleted = ok(await sb.from('sales_orders').delete().eq('so_no', soNo).select('id'));
      if (!deleted.length) throw new Error('Only an admin can delete an order');
    },
  };
}
