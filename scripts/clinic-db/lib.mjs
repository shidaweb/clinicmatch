// クリニックDB用スクリプトの共通処理（Node 20+、リポジトリ直下で実行）
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

/** リポジトリ直下の .env を読む（すでに環境変数があればそちらを優先） */
export function loadEnv(file = '.env') {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

export function supabase() {
  const url = process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('.env に PUBLIC_SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY が必要です');
  return createClient(url, key, { auth: { persistSession: false } });
}

export function args(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (const a of argv) {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    if (m) out[m[1]] = m[2] ?? true;
    else out._.push(a);
  }
  return out;
}

/** RFC 4180 の CSV を行の配列にする（BOM除去、引用符内の改行に対応） */
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v !== ''));
}

/** 機種名の照合用（src/lib/prospects.ts の normalizeAlias と同じ） */
export function normalizeAlias(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s・･®™]/g, '');
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function chunked(items, size, fn) {
  for (let i = 0; i < items.length; i += size) await fn(items.slice(i, i + size), i);
}

// 機種名ではなく「種類」を表すことば。これだけの機器名は機種なし（カテゴリだけ）として扱う
const GENERIC_DEVICE_WORDS = [
  '炭酸ガスレーザー',
  '炭酸ガス',
  'co2レーザー',
  'co²レーザー',
  'co2',
  'ピコレーザー',
  'ピコ秒レーザー',
  'ルビーレーザー',
  'qスイッチルビーレーザー',
  'qスイッチyagレーザー',
  'qスイッチヤグレーザー',
  'qスイッチnd:yagレーザー',
  'qyag',
  'ロングパルスnd:yagレーザー',
  'ロングパルスヤグレーザー',
  'nd:yagレーザー',
  'yagレーザー',
  'ヤグレーザー',
  'ダイオードレーザー',
  '半導体レーザー',
  'アレキサンドライトレーザー',
  'alexandrite',
  'エキシマライト',
  'エキシマレーザー',
  'ナローバンドuvb',
  'ipl光治療',
  'ipl',
  'フォトフェイシャル',
  '光治療器',
  '光治療',
  'hifu',
  'ハイフ',
  '高周波',
  'ラジオ波',
  'rf',
  '医療脱毛',
  '脂肪冷却',
  'フラクショナルレーザー',
  'フェイシャルレーザー',
  'レーザー',
  '電気メス',
  '超音波治療器',
  '超音波診断装置',
  '超音波',
  'エコー',
  'ダーモスコピー',
]
  .map((w) => normalizeAlias(w))
  .sort((a, b) => b.length - a.length);
const FILLER = /[()（）[\]「」:：/／,，、.\-+＋]|装置|治療器|照射器|医療用|低出力|全身照射型|治療|機器|器|機/g;

function isGenericDeviceName(value) {
  let s = normalizeAlias(value);
  if (!s) return true;
  for (const w of GENERIC_DEVICE_WORDS) s = s.split(w).join('');
  return s.replace(FILLER, '') === '';
}

/** 「ルメッカ（IPL光治療）」→ ['ルメッカ（IPL光治療）', 'ルメッカ', 'IPL光治療'] */
function nameVariants(value) {
  const v = String(value ?? '')
    .normalize('NFKC')
    .trim();
  if (!v) return [];
  const out = [v];
  const outer = v.replace(/\([^)]*\)/g, '').trim();
  if (outer && outer !== v) out.push(outer);
  for (const m of v.matchAll(/\(([^)]*)\)/g)) if (m[1].trim()) out.push(m[1].trim());
  return out;
}

/**
 * 読み取った機器1件を、機種辞書にそろえる。
 * 戻り値: { maker, model, category_slug, confidence }（機種が分からないときは model = null・inferred）
 * aliases: Map<正規化した別名, { maker, model, category_slug }>
 */
export function resolveDevice(d, aliases, validCats) {
  const cat = validCats.has(d.category_slug) ? d.category_slug : null;
  const variants = [...nameVariants(d.name_as_written), ...nameVariants(d.model)];
  const keys = variants.map((v) => normalizeAlias(v)).filter(Boolean);
  // 1. 完全一致
  for (const k of keys) {
    const hit = aliases.get(k);
    if (hit) return { maker: hit.maker, model: hit.model, category_slug: hit.category_slug, confidence: 'stated' };
  }
  // 2. 別名を含む（長い別名を優先。短すぎる別名は誤一致しやすいので4文字以上）
  let best = null;
  for (const [alias, row] of aliases) {
    if (alias.length < 4 || (best && alias.length <= best.alias.length)) continue;
    if (keys.some((k) => k.includes(alias))) best = { alias, row };
  }
  if (best)
    return {
      maker: best.row.maker,
      model: best.row.model,
      category_slug: best.row.category_slug,
      confidence: 'stated',
    };
  // 3. 種類名だけ（炭酸ガスレーザー、IPL など）は機種なし
  const name = d.model || d.name_as_written;
  if (!name || variants.every((v) => isGenericDeviceName(v)))
    return { maker: null, model: null, category_slug: cat, confidence: 'inferred' };
  // 4. 辞書にない機種名は、括弧の説明を外してそのまま残す
  //    （「IPL光治療（セレックV）」のように外側が種類名なら、括弧の中の製品名を使う）
  const vs = nameVariants(name);
  const model = (vs.slice(1).find((v) => !isGenericDeviceName(v)) ?? vs[0]).slice(0, 80);
  return { maker: d.maker || null, model, category_slug: cat, confidence: 'stated' };
}
