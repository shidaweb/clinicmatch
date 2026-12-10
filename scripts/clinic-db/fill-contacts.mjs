#!/usr/bin/env node
// 読み取り済みの院について、公開メールと問い合わせフォームのURLだけを補う（AIは使わない）。
// メニューの読み取り（crawl-menus.mjs）が終わったあとに流す。フォームの送信やメールの送信はしない。
//
// 使い方（リポジトリ直下で）:
//   node scripts/clinic-db/fill-contacts.mjs [--pref=東京都] [--limit=1000] [--dry-run]
//
// 守ること: robots.txt を守り、同じサイトへは3秒以上あける。読むのはトップと問い合わせページ1つだけ。
// すでに入っている値は上書きしない（空の項目だけ埋める）。
import { loadEnv, supabase, args } from './lib.mjs';
import { getPage, findContacts } from './web.mjs';

loadEnv();
const opt = args();
const LIMIT = Number(opt.limit ?? 1000);
const CONCURRENCY = 4;
const PORTALS =
  /hotpepper|tribeau|epark|byoinnavi|caloo|qlife|doctorsfile|medicalnote|instagram\.com|facebook\.com|x\.com|twitter\.com|ameblo\.jp|line\.me/i;
const db = supabase();

const probe = await db.from('prospects').select('contact_form_url').limit(1);
const HAS_FORM_COLUMN = !probe.error;
if (!HAS_FORM_COLUMN)
  console.log('contact_form_url 列がないので、メールだけ補います（migration 0025 を適用するとフォームも保存します）');

const targets = [];
for (let from = 0; targets.length < LIMIT; from += 1000) {
  let q = db
    .from('prospects')
    .select(
      HAS_FORM_COLUMN ? 'id, name, website_url, public_email, contact_form_url' : 'id, name, website_url, public_email'
    )
    .eq('crawl_status', 'done')
    .not('website_url', 'is', null)
    .order('id')
    .range(from, from + 999);
  q = HAS_FORM_COLUMN ? q.or('public_email.is.null,contact_form_url.is.null') : q.is('public_email', null);
  if (opt.pref) q = q.eq('prefecture', opt.pref);
  const { data, error } = await q;
  if (error) throw error;
  targets.push(...data);
  if (data.length < 1000) break;
}
targets.splice(LIMIT);
console.log(`対象: ${targets.length}院${opt['dry-run'] ? '（--dry-run: DBには書きません）' : ''}`);

const tally = { email: 0, form: 0, none: 0, failed: 0 };
let next = 0;
let processed = 0;
async function worker() {
  while (next < targets.length) {
    const p = targets[next++];
    try {
      if (PORTALS.test(p.website_url)) throw new Error('ポータル・SNSのURL');
      const top = await getPage(p.website_url);
      if (!top.html) throw new Error(top.blocked ? 'robots.txt で禁止' : top.error);
      const topUrl = top.finalUrl ?? p.website_url;
      const c = await findContacts(top.html, topUrl);
      const patch = {};
      if (!p.public_email && c.emails.length === 1) {
        // 候補が1つだけのときに入れる（複数あると採用窓口などが混じるので、運営が画面で選ぶ）
        patch.public_email = c.emails[0];
        patch.public_email_source_url = c.contactPageUrl ?? topUrl;
      }
      if (HAS_FORM_COLUMN && !p.contact_form_url && c.formUrl) patch.contact_form_url = c.formUrl;
      if (patch.public_email) tally.email++;
      if (patch.contact_form_url) tally.form++;
      if (!Object.keys(patch).length) tally.none++;
      if (opt['dry-run']) {
        if (Object.keys(patch).length || c.emails.length)
          console.log(`\n${p.name}`, JSON.stringify({ ...patch, candidates: c.emails }));
      } else if (Object.keys(patch).length) {
        const { error } = await db
          .from('prospects')
          .update({ ...patch, updated_at: new Date().toISOString() })
          .eq('id', p.id);
        if (error) throw error;
      }
    } catch (e) {
      tally.failed++;
      if (opt['dry-run']) console.error(`\n${p.name}: ${e.message ?? e}`);
    }
    processed++;
    process.stdout.write(`\r${processed}/${targets.length} ${JSON.stringify(tally)}`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(
  `\n完了: メールを補った ${tally.email}院、フォームを補った ${tally.form}院、見つからない ${tally.none}院、読めない ${tally.failed}院`
);
