#!/usr/bin/env node
// 医療情報ネットのオープンデータ（診療所）を prospects に取り込む。
//
// 使い方（リポジトリ直下で）:
//   node scripts/clinic-db/import-iryou-net.mjs <施設票.csv> <診療科・診療時間票.csv> [--pref=東京都] [--dry-run] [--all]
//
// - 既定では 美容皮膚科・美容外科・形成外科・皮膚科 を標榜する診療所だけを取り込む（--all で全診療所）
// - 美容皮膚科・美容外科を標榜していれば is_beauty = true
// - 2回目以降の取り込みでは、新しく出てきた診療所を「開業」、消えた診療所を「閉院」として prospect_signals に残す
// - 開設者が個人（法人でない）場合は名前を保存しない
// 出典: 厚生労働省「医療情報ネット」オープンデータ（公共データ利用規約 第1.0版）
import fs from 'node:fs';
import { loadEnv, supabase, args, parseCsv, chunked } from './lib.mjs';

loadEnv();
const opt = args();
const [facilityPath, specialtyPath] = opt._;
if (!facilityPath || !specialtyPath) {
  console.error(
    '使い方: node scripts/clinic-db/import-iryou-net.mjs <施設票.csv> <診療科・診療時間票.csv> [--pref=東京都] [--dry-run] [--all]'
  );
  process.exit(1);
}

const TARGET = ['美容皮膚科', '美容外科', '形成外科', '皮膚科'];
const BEAUTY = ['美容皮膚科', '美容外科'];

const PREFS = [
  '北海道',
  '青森県',
  '岩手県',
  '宮城県',
  '秋田県',
  '山形県',
  '福島県',
  '茨城県',
  '栃木県',
  '群馬県',
  '埼玉県',
  '千葉県',
  '東京都',
  '神奈川県',
  '新潟県',
  '富山県',
  '石川県',
  '福井県',
  '山梨県',
  '長野県',
  '岐阜県',
  '静岡県',
  '愛知県',
  '三重県',
  '滋賀県',
  '京都府',
  '大阪府',
  '兵庫県',
  '奈良県',
  '和歌山県',
  '鳥取県',
  '島根県',
  '岡山県',
  '広島県',
  '山口県',
  '徳島県',
  '香川県',
  '愛媛県',
  '高知県',
  '福岡県',
  '佐賀県',
  '長崎県',
  '熊本県',
  '大分県',
  '宮崎県',
  '鹿児島県',
  '沖縄県',
];

function splitAddress(address, prefCode) {
  const a = (address ?? '').trim();
  const pref = PREFS.find((p) => a.startsWith(p)) ?? PREFS[Number(prefCode) - 1] ?? null;
  const rest = pref && a.startsWith(pref) ? a.slice(pref.length) : a;
  const gun = /^[^市]*?郡/.test(rest) ? rest.match(/^(.+?郡.+?[町村])/)?.[1] : null;
  const city = gun ?? rest.match(/^(.+?市.+?区)/)?.[1] ?? rest.match(/^(.+?[市区町村])/)?.[1] ?? null;
  return { pref, city };
}

/** 見出しの候補から列番号を探す（定義書の版で列名が少し違っても動くように） */
function column(header, candidates, { required = true, label } = {}) {
  for (const c of candidates) {
    const i = header.findIndex((h) => h.trim() === c);
    if (i >= 0) return i;
  }
  for (const c of candidates) {
    const i = header.findIndex((h) => h.includes(c));
    if (i >= 0) return i;
  }
  if (required) {
    console.error(`列「${label ?? candidates[0]}」が見つかりません。見出し: ${header.join(' | ')}`);
    process.exit(1);
  }
  return -1;
}

const facility = parseCsv(fs.readFileSync(facilityPath, 'utf8'));
const specialty = parseCsv(fs.readFileSync(specialtyPath, 'utf8'));
const fh = facility[0];
const sh = specialty[0];
console.log('施設票の見出し:', fh.join(' | '));
console.log('診療科票の見出し:', sh.join(' | '));

const F = {
  id: column(fh, ['ID', '医療機関コード', '施設ID'], { label: 'ID' }),
  name: column(fh, ['正式名称', '名称', '医療機関名称'], { label: '名称' }),
  pref: column(fh, ['都道府県名', '都道府県コード', '都道府県'], { label: '都道府県' }),
  address: column(fh, ['所在地', '住所'], { label: '所在地' }),
  postal: column(fh, ['郵便番号'], { required: false }),
  phone: column(fh, ['案内用電話番号', '電話番号'], { required: false }),
  url: column(fh, ['案内用ホームページアドレス', 'ホームページアドレス', 'ホームページ', 'URL'], { required: false }),
  owner: column(fh, ['開設者名', '開設者'], { required: false }),
};
const S = {
  id: column(sh, ['ID', '医療機関コード', '施設ID'], { label: 'ID' }),
  name: column(sh, ['診療科目名', '診療科名', '診療科目', '標榜科目'], { label: '診療科目名' }),
};

const specialties = new Map();
for (const r of specialty.slice(1)) {
  const id = r[S.id]?.trim();
  const name = r[S.name]?.trim();
  if (!id || !name) continue;
  const set = specialties.get(id) ?? new Set();
  set.add(name);
  specialties.set(id, set);
}

const clean = (v) => (v ?? '').trim() || null;
const isCorp = (v) => /法人|会社|財団|社団|組合|機構|大学|病院|生協|連合会/.test(v ?? '');
const rows = [];
for (const r of facility.slice(1)) {
  const id = clean(r[F.id]);
  if (!id) continue;
  const { pref, city } = splitAddress(r[F.address], r[F.pref]);
  if (opt.pref && pref !== opt.pref) continue;
  const specs = [...(specialties.get(id) ?? [])];
  const hit = specs.filter((s) => TARGET.some((t) => s.includes(t)));
  if (!opt.all && !hit.length) continue;
  let url = clean(r[F.url]);
  if (url && !/^https?:\/\//i.test(url)) url = `http://${url}`;
  const owner = F.owner >= 0 ? clean(r[F.owner]) : null;
  rows.push({
    source: 'iryou_net',
    source_id: id,
    name: clean(r[F.name]),
    corp_name: isCorp(owner) ? owner : null,
    postal_code: F.postal >= 0 ? clean(r[F.postal])?.replace(/[^0-9-]/g, '') || null : null,
    prefecture: pref,
    city,
    address: clean(r[F.address]),
    phone: F.phone >= 0 ? clean(r[F.phone]) : null,
    website_url: url,
    specialties: specs,
    beauty: specs.some((s) => BEAUTY.some((b) => s.includes(b))),
  });
}
console.log(
  `対象の診療所: ${rows.length}件（うち美容系標榜 ${rows.filter((r) => r.beauty).length}件、サイトあり ${rows.filter((r) => r.website_url).length}件）`
);
if (opt['dry-run']) {
  console.log(rows.slice(0, 5));
  process.exit(0);
}

const db = supabase();
// 取り込み前にある ID（差分で開業・閉院を出すため）
const existing = new Set();
for (let from = 0; ; from += 1000) {
  let q = db
    .from('prospects')
    .select('source_id')
    .eq('source', 'iryou_net')
    .range(from, from + 999);
  if (opt.pref) q = q.eq('prefecture', opt.pref);
  const { data, error } = await q;
  if (error) throw error;
  for (const r of data) existing.add(r.source_id);
  if (data.length < 1000) break;
}
const firstImport = existing.size === 0;

// is_beauty は true のときだけ送る（メニューから美容系と判定した院を false に戻さないため）
const withoutFlag = (r) => {
  const copy = { ...r };
  delete copy.beauty;
  return copy;
};
const beautyRows = rows.filter((r) => r.beauty).map((r) => ({ ...withoutFlag(r), is_beauty: true }));
const otherRows = rows.filter((r) => !r.beauty).map(withoutFlag);
let done = 0;
for (const group of [beautyRows, otherRows]) {
  await chunked(group, 500, async (batch) => {
    const { error } = await db.from('prospects').upsert(batch, { onConflict: 'source,source_id' });
    if (error) throw error;
    done += batch.length;
    process.stdout.write(`\r取り込み ${done}/${rows.length}`);
  });
}
console.log('');
// サイトのない院は読み取りの対象外にする
await db
  .from('prospects')
  .update({ crawl_status: 'no_site' })
  .eq('source', 'iryou_net')
  .is('website_url', null)
  .eq('crawl_status', 'pending');

if (!firstImport) {
  const seen = new Set(rows.map((r) => r.source_id));
  const opened = rows.filter((r) => !existing.has(r.source_id)).map((r) => r.source_id);
  const closed = [...existing].filter((id) => !seen.has(id));
  const idOf = async (sourceIds) => {
    const out = [];
    await chunked(sourceIds, 300, async (b) => {
      const { data } = await db
        .from('prospects')
        .select('id, source_id, name')
        .eq('source', 'iryou_net')
        .in('source_id', b);
      out.push(...(data ?? []));
    });
    return out;
  };
  const signals = [
    ...(await idOf(opened)).map((p) => ({
      prospect_id: p.id,
      kind: 'opened',
      source: 'iryou_net',
      detail: { name: p.name },
    })),
    ...(await idOf(closed)).map((p) => ({
      prospect_id: p.id,
      kind: 'closed',
      source: 'iryou_net',
      detail: { name: p.name },
    })),
  ];
  await chunked(signals, 500, async (b) => {
    const { error } = await db.from('prospect_signals').insert(b);
    if (error) throw error;
  });
  // 名簿から消えた院は閉院扱いにして案内の候補から外す
  await chunked(closed, 300, async (b) => {
    await db
      .from('prospects')
      .update({ status: 'closed' })
      .eq('source', 'iryou_net')
      .in('source_id', b)
      .neq('status', 'member');
  });
  console.log(`新しく出てきた診療所 ${opened.length}件、名簿から消えた診療所 ${closed.length}件を記録しました`);
}
console.log('完了');
