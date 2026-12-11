#!/usr/bin/env node
// クリニックの公式サイトから施術メニューと使っている機器を読み取り、prospect_menus / prospect_devices に入れる。
//
// 使い方（リポジトリ直下で）:
//   node scripts/clinic-db/crawl-menus.mjs [--pref=東京都] [--limit=100] [--recrawl-days=30] [--beauty] [--id=<prospect id>] [--dry-run]
//   node scripts/clinic-db/crawl-menus.mjs --non-beauty [--limit=1000]
//     美容の届け出がない院（is_beauty=false）を読み、自費の美容メニュー（植毛・AGAを含む）があるときだけ美容系にする。
//     美容系にした理由は prospect_signals（kind='other'）に残す
//
// 守ること:
// - robots.txt で禁止されているページは読まない（User-agent: * と ClinicMatchBot を見る）
// - 1院あたりトップ、問い合わせページ1つ、メニュー・料金らしいページを最大4ページ。同じサイトへは3秒以上あけて取得
// - 読むのは名簿にある公式サイトだけ。ポータルサイトは読まない
// - 院長名などの個人名は保存しない。メールはクリニックが自分で公開しているもの（院のドメインかフリーメール）だけ
// - 問い合わせフォームはURLを保存するだけ。送信はしない（予約・採用のフォームは保存しない）
// 必要な環境変数（.env）: PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY（または ant auth login）
// モデルは既定で claude-haiku-5-5（CLAUDE_MODEL で変更可）
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod/v4';
import { loadEnv, supabase, args, resolveDevice } from './lib.mjs';
import { getPage, htmlToText, findContacts, emailsIn, clinicEmails } from './web.mjs';

loadEnv();
const opt = args();
const LIMIT = Number(opt.limit ?? 100);
const RECRAWL_DAYS = Number(opt['recrawl-days'] ?? 30);
const MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5';
const CONCURRENCY = 4;
const PORTALS =
  /hotpepper|tribeau|epark|byoinnavi|caloo|qlife|doctorsfile|medicalnote|beauty\.hotpepper|instagram\.com|facebook\.com|x\.com|twitter\.com|ameblo\.jp|line\.me/i;

const CATEGORIES = {
  'hair-removal': '脱毛（医療レーザー脱毛など）',
  'pico-laser': 'ピコレーザー（ピコ秒レーザー、ピコトーニング、ピコフラクショナル）',
  yag: 'YAG・Qスイッチレーザー（レーザートーニング、ナノ秒のシミ取り、ロングパルスYAG）',
  co2: 'CO2レーザー（炭酸ガスレーザー、ほくろ除去、フラクショナルCO2）',
  ipl: 'IPL・光治療（フォトフェイシャル、BBL、ライムライト）',
  hifu: 'HIFU（ハイフ、ウルセラ、ウルトラフォーマー）',
  rf: 'RF・高周波（サーマクール、ポテンツァ、モフィウス8、高周波たるみ治療）',
  body: '痩身・ボディ（脂肪冷却、EMS、医療痩身機器）',
  'facial-care': 'ピーリング・導入（ハイドラフェイシャル、ダーマペン、エレクトロポレーション、イオン導入）',
  diagnostics: '診断・測定機器（肌診断 VISIA など）',
  others: 'その他の機器を使う施術',
};

const Extract = z.object({
  is_beauty_clinic: z.boolean().describe('自由診療の美容医療（美容皮膚科・美容外科）のメニューがあるか'),
  has_aesthetic_menu: z
    .boolean()
    .describe(
      '自費の美容医療を提供しているか（レーザー、HIFU、医療脱毛、ボトックス・ヒアルロン酸などの注入、肌の若返り、植毛、AGA治療など）。保険診療の皮膚科・形成外科だけ、またはプラセンタ注射・にんにく注射・ビタミン点滴・サプリ・ED治療だけなら false'
    ),
  aesthetic_reason: z
    .string()
    .nullable()
    .describe('has_aesthetic_menu の根拠を短く（例: 医療脱毛・HIFUの自費料金表あり）。40字以内'),
  menus: z
    .array(
      z.object({
        name: z.string().describe('サイト上の施術メニュー名（そのままの表記、40字以内）'),
        category_slug: z
          .string()
          .nullable()
          .describe('機器を使う施術ならカテゴリのslug。注射・内服・手術など機器を使わない施術は null'),
        price_text: z.string().nullable().describe('料金の表記（例: 1回 33,000円）。なければ null'),
        price_min: z.number().int().nullable().describe('料金の最小値（円、税込でも税別でもよい）。なければ null'),
      })
    )
    .describe('美容医療の施術メニュー。保険診療の病名や一般診療は含めない。最大80件'),
  devices: z
    .array(
      z.object({
        name_as_written: z
          .string()
          .describe(
            'サイトに書かれている機器の製品名そのまま（例: ウルセラ、ピコシュア、ジェントルマックスプロ）。「炭酸ガスレーザー」「IPL」「ピコレーザー」のような種類名だけのものは入れない'
          ),
        maker: z.string().nullable(),
        model: z
          .string()
          .nullable()
          .describe(
            '正式な機種名（英字表記が分かれば英字）。メーカー名や括弧の説明は含めない。種類名しか分からなければ null'
          ),
        category_slug: z.string().nullable(),
        evidence: z.string().describe('機器名が出てくる箇所の短い引用（60字以内）'),
      })
    )
    .describe(
      'サイトに製品名（ブランド名・機種名）が明記されている美容医療の機器だけ。推測で書かない。種類名だけのもの、化粧品・薬剤名、一般診療の検査機器（エコー、骨密度、内視鏡など）は含めない'
    ),
  closing_notice: z.boolean().describe('閉院・休院・移転のお知らせがあるか'),
  public_email: z
    .string()
    .nullable()
    .describe(
      '候補のうち、クリニックの一般の問い合わせ先として公開されているアドレス。採用・予約システム・他社のものは除く。なければ null'
    ),
  refuses_sales: z.boolean().describe('「営業のご連絡はお断り」など、営業目的の連絡を断る表記があるか'),
});

const SYSTEM = `あなたは日本の美容クリニックの公式サイトから、施術メニューと使っている医療機器を整理する担当です。
与えられるのはサイトのページ本文（HTMLからテキストにしたもの）です。書かれていることだけを使い、推測で補わないでください。
カテゴリのslugは次から選びます:
${Object.entries(CATEGORIES)
  .map(([k, v]) => `- ${k}: ${v}`)
  .join('\n')}
機器の製品名が書かれていない施術（例: 「医療脱毛」「炭酸ガスレーザー」「IPL光治療」だけ）は menus にカテゴリ付きで入れ、devices には入れません。
人名（院長名など）は出力に含めません。`;

const db = supabase();
const anthropic = new Anthropic();

// 機種辞書
const { data: aliasRows, error: aliasError } = await db
  .from('equipment_aliases')
  .select('alias, maker, model, category_slug');
if (aliasError)
  throw new Error(`equipment_aliases を読めません（migration 0023 は適用済みですか）: ${aliasError.message}`);
const aliases = new Map(aliasRows.map((a) => [a.alias, a]));
const VALID_CATS = new Set(Object.keys(CATEGORIES));
// 問い合わせフォームの列（migration 0025）。まだなければフォームは保存しない
const HAS_FORM_COLUMN = !(await db.from('prospects').select('contact_form_url').limit(1)).error;
if (!HAS_FORM_COLUMN)
  console.log('contact_form_url 列がないので、問い合わせフォームは保存しません（migration 0025 を適用してください）');

// 対象の院
let query = db
  .from('prospects')
  .select('id, name, website_url, is_beauty, last_crawled_at, crawl_status')
  .not('website_url', 'is', null)
  .neq('status', 'closed')
  .order('last_crawled_at', { ascending: true, nullsFirst: true })
  .limit(LIMIT);
if (opt.id)
  query = db
    .from('prospects')
    .select('id, name, website_url, is_beauty, last_crawled_at, crawl_status')
    .eq('id', opt.id);
else {
  const before = new Date(Date.now() - RECRAWL_DAYS * 86_400_000).toISOString();
  query = query.or(`last_crawled_at.is.null,last_crawled_at.lt."${before}"`);
  if (opt.pref) query = query.eq('prefecture', opt.pref);
  if (opt.beauty) query = query.eq('is_beauty', true);
  if (opt['non-beauty']) query = query.eq('is_beauty', false);
}
const { data: targets, error: targetError } = await query;
if (targetError) throw targetError;
console.log(`読み取り対象: ${targets.length}院（モデル ${MODEL}）`);

// --- 取得まわり（robots.txt・3秒間隔・文字コードは web.mjs） ---
const MENU_LINK =
  /menu|price|fee|ryokin|treatment|machine|device|beauty|biyou|skin|料金|メニュー|施術|治療|診療内容|価格|美容|機器|脱毛|しみ|シミ|たるみ/i;
function menuLinks(html, base) {
  const out = new Map();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url;
    try {
      url = new URL(m[1], base);
    } catch {
      continue;
    }
    if (url.host !== new URL(base).host || !/^https?:$/.test(url.protocol)) continue;
    if (/\.(pdf|jpe?g|png|gif|webp|zip)$/i.test(url.pathname)) continue;
    const text = htmlToText(m[2]).slice(0, 40);
    const score =
      (MENU_LINK.test(text) ? 2 : 0) +
      (MENU_LINK.test(url.pathname) ? 1 : 0) +
      (/料金|price|fee/i.test(text + url.pathname) ? 1 : 0);
    if (score > 0) {
      url.hash = '';
      const key = url.toString();
      out.set(key, Math.max(out.get(key) ?? 0, score));
    }
  }
  return [...out.entries()].sort((a, b) => b[1] - a[1]).map(([u]) => u);
}

// --- 1院の処理 ---
async function crawlOne(p) {
  const now = new Date().toISOString();
  const update = (patch) =>
    db
      .from('prospects')
      .update({ ...patch, last_crawled_at: now, updated_at: now })
      .eq('id', p.id);
  if (PORTALS.test(p.website_url)) {
    await update({ crawl_status: 'skipped', crawl_error: 'ポータル・SNSのURL' });
    return 'skipped';
  }
  let top;
  try {
    top = await getPage(p.website_url);
  } catch (e) {
    await update({ crawl_status: 'failed', crawl_error: String(e.message ?? e).slice(0, 200) });
    return 'failed';
  }
  if (top.blocked) {
    await update({ crawl_status: 'blocked', crawl_error: 'robots.txt で禁止' });
    return 'blocked';
  }
  if (!top.html) {
    await update({ crawl_status: 'failed', crawl_error: top.error });
    return 'failed';
  }
  const pages = [{ url: top.finalUrl ?? p.website_url, text: htmlToText(top.html) }];
  const topUrl = top.finalUrl ?? p.website_url;
  // 公開メールと問い合わせフォーム（問い合わせページを最大1ページ読む）
  const contacts = await findContacts(top.html, topUrl).catch(() => ({ emails: [], formUrl: null }));
  const found = new Set(contacts.emails);
  for (const link of menuLinks(top.html, top.finalUrl ?? p.website_url).slice(0, 4)) {
    try {
      const page = await getPage(link);
      if (page.html) {
        pages.push({ url: page.finalUrl ?? link, text: htmlToText(page.html) });
        for (const e of clinicEmails(emailsIn(page.html), topUrl)) found.add(e);
      }
    } catch {
      /* 1ページ失敗しても続ける */
    }
  }
  const emails = new Set([...found].slice(0, 10));

  const body = pages
    .map((pg) => `### ${pg.url}\n${pg.text.slice(0, 15000)}`)
    .join('\n\n')
    .slice(0, 50000);
  const response = await anthropic.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    output_config: { format: zodOutputFormat(Extract) },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `クリニック名: ${p.name}\nメールアドレスの候補: ${[...emails].slice(0, 10).join(', ') || 'なし'}\n\n${body}`,
      },
    ],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) {
    await update({ crawl_status: 'failed', crawl_error: `読み取り結果なし（${response.stop_reason}）` });
    return 'failed';
  }
  const out = response.parsed_output;
  const sourceUrl = pages[pages.length > 1 ? 1 : 0].url;
  usage.input += response.usage.input_tokens;
  usage.output += response.usage.output_tokens;

  if (opt['dry-run']) {
    console.log(JSON.stringify({ name: p.name, contact_form_url: contacts.formUrl, ...out }, null, 2));
    return 'done';
  }

  // メニュー: 新しいものは追加、見えなくなったものは removed_at
  const firstCrawl = !p.last_crawled_at;
  const { data: oldMenus } = await db.from('prospect_menus').select('id, name, removed_at').eq('prospect_id', p.id);
  const oldByName = new Map((oldMenus ?? []).map((m) => [m.name, m]));
  const seen = new Set();
  const signals = [];
  for (const m of out.menus.slice(0, 80)) {
    const name = m.name.trim().slice(0, 80);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const row = {
      category_slug: VALID_CATS.has(m.category_slug) ? m.category_slug : null,
      price_text: m.price_text?.slice(0, 80) ?? null,
      price_min: m.price_min,
      source_url: sourceUrl,
      last_seen_at: now,
      removed_at: null,
    };
    const old = oldByName.get(name);
    if (old) await db.from('prospect_menus').update(row).eq('id', old.id);
    else {
      await db.from('prospect_menus').insert({ prospect_id: p.id, name, ...row });
      if (!firstCrawl)
        signals.push({ prospect_id: p.id, kind: 'menu_added', source: 'web', source_url: sourceUrl, detail: { name } });
    }
  }
  for (const old of oldMenus ?? []) {
    if (!seen.has(old.name) && !old.removed_at) {
      await db.from('prospect_menus').update({ removed_at: now }).eq('id', old.id);
      signals.push({ prospect_id: p.id, kind: 'menu_removed', source: 'web', detail: { name: old.name } });
    }
  }

  // 機器: 名前が書かれているもの（stated）＋ 機器名のないカテゴリ（inferred、model なし）
  const devices = new Map();
  for (const d of out.devices) {
    const r = resolveDevice(d, aliases, VALID_CATS);
    // 機種の分からない種類名は、下のカテゴリ推定（inferred）と同じ扱い
    const key = r.model ? `${r.model.toLowerCase()}|${r.category_slug ?? ''}` : `|${r.category_slug ?? ''}`;
    if (!r.model && (!r.category_slug || devices.has(key))) continue;
    if (devices.has(key)) continue;
    devices.set(key, { ...r, evidence: d.evidence.slice(0, 120) });
  }
  const statedCats = new Set([...devices.values()].filter((d) => d.model).map((d) => d.category_slug));
  for (const m of out.menus) {
    const cat = VALID_CATS.has(m.category_slug) ? m.category_slug : null;
    if (!cat || statedCats.has(cat) || devices.has(`|${cat}`)) continue;
    devices.set(`|${cat}`, {
      maker: null,
      model: null,
      category_slug: cat,
      confidence: 'inferred',
      evidence: m.name.slice(0, 120),
    });
  }
  const { data: oldDevices } = await db
    .from('prospect_devices')
    .select('id, model, category_slug, confidence')
    .eq('prospect_id', p.id);
  const oldKey = (d) => `${(d.model ?? '').toLowerCase()}|${d.category_slug ?? ''}`;
  const oldMap = new Map((oldDevices ?? []).map((d) => [oldKey(d), d]));
  for (const [key, d] of devices) {
    const old = oldMap.get(key);
    if (old) {
      // 運営が確認済みにしたものは上書きしない
      const patch = { last_seen_at: now, evidence: d.evidence, source_url: sourceUrl };
      if (old.confidence !== 'confirmed') patch.confidence = d.confidence;
      await db.from('prospect_devices').update(patch).eq('id', old.id);
    } else {
      await db.from('prospect_devices').insert({ prospect_id: p.id, ...d, source_url: sourceUrl });
      if (!firstCrawl && d.model)
        signals.push({
          prospect_id: p.id,
          kind: 'device_added',
          source: 'web',
          source_url: sourceUrl,
          detail: { name: d.model },
        });
    }
  }
  if (out.closing_notice)
    signals.push({
      prospect_id: p.id,
      kind: 'closing_notice',
      source: 'web',
      source_url: sourceUrl,
      detail: { name: '閉院・移転などのお知らせ' },
    });
  // 美容系かどうか。--non-beauty（届け出のない院）では、AI が自費の美容メニューありと判断したときだけ美容系にする
  const nonBeautyMode = Boolean(opt['non-beauty']) && !p.is_beauty;
  const becomeBeauty = nonBeautyMode
    ? out.has_aesthetic_menu
    : out.is_beauty_clinic || out.has_aesthetic_menu || out.menus.some((m) => VALID_CATS.has(m.category_slug));
  if (becomeBeauty && !p.is_beauty)
    signals.push({
      prospect_id: p.id,
      kind: 'other',
      source: 'web',
      source_url: topUrl,
      detail: {
        name: '美容系に分類',
        reason: out.aesthetic_reason ?? null,
        mode: nonBeautyMode ? 'non-beauty' : 'crawl',
        menus: out.menus.length,
      },
    });
  if (signals.length) await db.from('prospect_signals').insert(signals);

  const picked = out.public_email?.trim().toLowerCase();
  const email = picked && emails.has(picked) ? picked : null;
  await update({
    crawl_status: 'done',
    crawl_error: null,
    ...(becomeBeauty ? { is_beauty: true } : {}),
    public_email: email,
    public_email_source_url: email ? (contacts.contactPageUrl ?? topUrl) : null,
    refuses_sales: out.refuses_sales,
    ...(HAS_FORM_COLUMN ? { contact_form_url: contacts.formUrl } : {}),
  });
  return 'done';
}

// --- 実行 ---
const usage = { input: 0, output: 0 };
const tally = {};
let next = 0;
async function worker() {
  while (next < targets.length) {
    const p = targets[next++];
    let result;
    try {
      result = await crawlOne(p);
    } catch (e) {
      result = 'failed';
      console.error(`\n${p.name}: ${e.message ?? e}`);
      await db
        .from('prospects')
        .update({
          crawl_status: 'failed',
          crawl_error: String(e.message ?? e).slice(0, 200),
          last_crawled_at: new Date().toISOString(),
        })
        .eq('id', p.id);
    }
    tally[result] = (tally[result] ?? 0) + 1;
    process.stdout.write(
      `\r${Object.values(tally).reduce((a, b) => a + b, 0)}/${targets.length} ${JSON.stringify(tally)}`
    );
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(`\n完了。トークン 入力 ${usage.input.toLocaleString()} / 出力 ${usage.output.toLocaleString()}`);
