#!/usr/bin/env node
// 読み取り済みの prospect_devices を、今の機種辞書と lib.mjs の resolveDevice でそろえ直す（一度きりの整理用）。
//
// 使い方（リポジトリ直下で）:
//   node scripts/clinic-db/renormalize-devices.mjs            # 変わる内容を表示するだけ（DBには書かない）
//   node scripts/clinic-db/renormalize-devices.mjs --apply    # DBに反映する
//   --extra-aliases=supabase/migrations/0024_equipment_aliases_more.sql  まだ本番に入れていない別名も使って試す
//
// 運営が確認済み（confirmed）にした行は変えない。同じ院で同じ機種になった行は1つにまとめる。
import fs from 'node:fs';
import { loadEnv, supabase, args, normalizeAlias, resolveDevice } from './lib.mjs';

loadEnv();
const opt = args();
const db = supabase();

const { data: aliasRows, error } = await db.from('equipment_aliases').select('alias, maker, model, category_slug');
if (error) throw error;
const aliases = new Map(aliasRows.map((a) => [a.alias, a]));
if (opt['extra-aliases']) {
  const sql = fs.readFileSync(opt['extra-aliases'], 'utf8');
  for (const m of sql.matchAll(/\('([^']+)',\s*'([^']+)',\s*'([^']+)',\s*'([^']+)'\)/g)) {
    const alias = normalizeAlias(m[1]);
    if (!aliases.has(alias)) aliases.set(alias, { alias, maker: m[2], model: m[3], category_slug: m[4] });
  }
}
const { data: cats } = await db.from('categories').select('slug');
const validCats = new Set(cats.map((c) => c.slug));

const rows = [];
for (let from = 0; ; from += 1000) {
  const { data, error: e } = await db
    .from('prospect_devices')
    .select('id, prospect_id, maker, model, category_slug, confidence, evidence, first_seen_at')
    .order('first_seen_at')
    .range(from, from + 999);
  if (e) throw e;
  rows.push(...data);
  if (data.length < 1000) break;
}

const updates = [];
const deletes = [];
const seen = new Map(); // prospect_id|model|category → 残す行
const keyOf = (pid, d) => `${pid}|${(d.model ?? '').toLowerCase()}|${d.category_slug ?? ''}`;
// 確認済みと、機種名のある行を先に見る（まとめるときに残す側）
const ordered = [...rows].sort(
  (a, b) => (b.confidence === 'confirmed') - (a.confidence === 'confirmed') || !!b.model - !!a.model
);
for (const row of ordered) {
  if (row.confidence === 'confirmed') {
    seen.set(keyOf(row.prospect_id, row), row);
    continue;
  }
  const next = row.model
    ? resolveDevice(
        { name_as_written: row.model, model: row.model, maker: row.maker, category_slug: row.category_slug },
        aliases,
        validCats
      )
    : { maker: null, model: null, category_slug: row.category_slug, confidence: 'inferred' };
  const key = keyOf(row.prospect_id, next);
  if (seen.has(key) || (!next.model && !next.category_slug)) {
    deletes.push(row);
    continue;
  }
  seen.set(key, row);
  if (
    next.model !== row.model ||
    next.maker !== row.maker ||
    next.category_slug !== row.category_slug ||
    next.confidence !== row.confidence
  )
    updates.push({ row, next });
}

console.log(`機器 ${rows.length}行 → 変更 ${updates.length}行、重複で削除 ${deletes.length}行`);
const show = (d) => `${d.maker ?? ''} ${d.model ?? '(機種不明)'} [${d.category_slug ?? '-'}]`.trim();
const tally = {};
for (const { row, next } of updates) {
  const k = `${show(row)}  →  ${show(next)}`;
  tally[k] = (tally[k] ?? 0) + 1;
}
for (const [k, n] of Object.entries(tally)
  .sort((a, b) => b[1] - a[1])
  .slice(0, Number(opt.show ?? 40)))
  console.log(`${n}  ${k}`);

// そろえたあとの上位機種
const after = new Map();
const removed = new Set(deletes.map((d) => d.id));
const nextById = new Map(updates.map((u) => [u.row.id, u.next]));
for (const row of rows) {
  if (removed.has(row.id)) continue;
  const d = nextById.get(row.id) ?? row;
  if (!d.model) continue;
  const k = `${d.maker ?? ''} ${d.model}`.trim();
  (after.get(k) ?? after.set(k, new Set()).get(k)).add(row.prospect_id);
}
console.log('\nそろえたあとの上位15機種（院の数）');
for (const [k, s] of [...after].sort((a, b) => b[1].size - a[1].size).slice(0, 15)) console.log(`${s.size}  ${k}`);

if (!opt.apply) {
  console.log('\n（--apply なしなので、DBには書いていません）');
  process.exit(0);
}
// 先に重複を消してから名前を変える（一意制約にぶつからないように）
for (let i = 0; i < deletes.length; i += 200) {
  const { error: e } = await db
    .from('prospect_devices')
    .delete()
    .in(
      'id',
      deletes.slice(i, i + 200).map((d) => d.id)
    );
  if (e) throw e;
}
for (const { row, next } of updates) {
  const { error: e } = await db.from('prospect_devices').update(next).eq('id', row.id);
  if (e) throw e;
}
console.log('反映しました');
