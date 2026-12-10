// クリニックのサイトを読むときの共通処理（robots.txt を守り、同じサイトへは3秒以上あける）
import { sleep } from './lib.mjs';

export const UA = 'Mozilla/5.0 (compatible; ClinicMatchBot/1.0; +https://clinicmatch.org/about)';

const robotsCache = new Map();
const lastHit = new Map();

export async function politeFetch(url) {
  const host = new URL(url).host;
  const wait = (lastHit.get(host) ?? 0) + 3000 - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.set(host, Date.now());
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'ja' },
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
  });
  return res;
}

export async function robotsAllows(url) {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    let rules = [];
    try {
      const res = await politeFetch(`${u.origin}/robots.txt`);
      if (res.ok) rules = parseRobots(await res.text());
    } catch {
      /* robots.txt が取れないときは制限なしとして扱う */
    }
    robotsCache.set(u.origin, rules);
  }
  const rules = robotsCache.get(u.origin);
  const path = u.pathname + u.search;
  let verdict = { allow: true, len: -1 };
  for (const r of rules) {
    if (r.path && path.startsWith(r.path) && r.path.length > verdict.len)
      verdict = { allow: r.allow, len: r.path.length };
  }
  return verdict.allow;
}

function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) groups.push((current = { agents: [], rules: [] }));
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!current) continue;
      if (key === 'disallow') current.rules.push({ allow: false, path: value });
      if (key === 'allow') current.rules.push({ allow: true, path: value });
    }
  }
  const mine = groups.find((g) => g.agents.some((a) => a.includes('clinicmatchbot')));
  const star = groups.find((g) => g.agents.includes('*'));
  return (mine ?? star)?.rules.filter((r) => r.path !== '' || r.allow) ?? [];
}

export async function getPage(url) {
  if (!(await robotsAllows(url))) return { blocked: true };
  const res = await politeFetch(url);
  if (!res.ok) return { error: `HTTP ${res.status}` };
  const type = res.headers.get('content-type') ?? '';
  if (!/html/i.test(type)) return { error: `not html (${type})` };
  const buf = new Uint8Array(await res.arrayBuffer()).slice(0, 2_000_000);
  let charset = type.match(/charset=([\w-]+)/i)?.[1];
  if (!charset) {
    const head = new TextDecoder('latin1').decode(buf.slice(0, 4096));
    charset = head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8';
  }
  let html;
  try {
    html = new TextDecoder(charset.toLowerCase().replace('x-sjis', 'shift_jis')).decode(buf);
  } catch {
    html = new TextDecoder('utf-8').decode(buf);
  }
  return { html, finalUrl: res.url };
}

export function htmlToText(html) {
  return html
    .replace(/<(script|style|noscript|svg|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d|dt|dd|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t\u3000]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

// --- 連絡先（メール・問い合わせフォーム） ---
export const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

const FREE_MAIL =
  /^(gmail\.com|googlemail\.com|yahoo\.co\.jp|ymail\.ne\.jp|icloud\.com|me\.com|outlook\.(com|jp)|hotmail\.(com|co\.jp)|live\.jp|docomo\.ne\.jp|ezweb\.ne\.jp|au\.com|softbank\.ne\.jp|i\.softbank\.jp|nifty\.com|biglobe\.ne\.jp|ocn\.ne\.jp|so-net\.ne\.jp|plala\.or\.jp)$/;

/** clinic-a.co.jp → clinic-a.co.jp、www.clinic-a.com → clinic-a.com */
export function baseDomain(host) {
  const parts = String(host ?? '')
    .toLowerCase()
    .replace(/^www\./, '')
    .split('.');
  const jpSecond = parts.at(-1) === 'jp' && /^(co|or|ne|ac|go|ed|gr|lg|ad)$/.test(parts.at(-2) ?? '');
  return parts.slice(jpSecond ? -3 : -2).join('.');
}

/** ページのHTMLからメールアドレスを拾う（mailto と本文） */
export function emailsIn(html) {
  const out = new Set();
  const decoded = html.replace(/&#64;|&#x40;|%40|＠/gi, '@');
  for (const m of decoded.matchAll(/mailto:([^"'?<>\s]+)/gi)) out.add(m[1]);
  for (const e of htmlToText(decoded).match(EMAIL) ?? []) out.add(e);
  return out;
}

/**
 * 院のサイトのアドレスだけ残す。院のドメインか、フリーメールのものだけ。
 * 制作会社・ポータル・予約システムなど、ほかのドメインのものは外す。
 */
export function clinicEmails(emails, siteUrl) {
  const site = baseDomain(new URL(siteUrl).host);
  const out = [];
  for (const raw of emails) {
    const e = String(raw)
      .trim()
      .toLowerCase()
      .replace(/^mailto:/, '')
      .replace(/[.,;:)]+$/, '');
    const m = e.match(/^[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,})$/);
    if (!m) continue;
    if (/\.(png|jpe?g|gif|webp|svg)$/.test(e) || /example\.|sentry|wixpress|@2x/.test(e)) continue;
    if (baseDomain(m[1]) !== site && !FREE_MAIL.test(m[1])) continue;
    if (!out.includes(e)) out.push(e);
  }
  return out;
}

// 問い合わせフォームを置ける外部のフォームサービス
const FORM_TOOLS =
  /^(docs\.google\.com\/forms|forms\.gle|form\.run|tayori\.com|formzu\.net|ws\.formzu\.net|(ssl\.)?form-mailer\.jp|share\.hsforms\.com|forms\.office\.com|form\.jotform\.com|ssl\.formman\.com|questant\.jp)/i;
const CONTACT_LINK =
  /お問い?合わ?せ|問合せ|問い合わせ|ご相談フォーム|メールフォーム|contact|inquiry|enquiry|toiawase|otoiawase|mailform/i;
// 患者さんの予約・採用の窓口は、営業の連絡先にしない
const NOT_CONTACT = /予約|reserve|reservation|booking|yoyaku|recruit|採用|求人|entry|カウンセリング/i;

/** トップページのリンクから、問い合わせページらしいものを探す（よいものから順に） */
export function contactLinks(html, base) {
  const out = new Map();
  const host = new URL(base).host;
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url;
    try {
      url = new URL(m[1], base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    const text = htmlToText(m[2]).slice(0, 40);
    const tool = FORM_TOOLS.test(url.host + url.pathname);
    if (!tool && url.host !== host) continue;
    if (NOT_CONTACT.test(text) || NOT_CONTACT.test(url.pathname)) continue;
    const score = (CONTACT_LINK.test(text) ? 2 : 0) + (CONTACT_LINK.test(url.pathname) ? 1 : 0) + (tool ? 1 : 0);
    if (!score) continue;
    url.hash = '';
    const key = url.toString();
    out.set(key, Math.max(out.get(key) ?? 0, score));
  }
  return [...out.entries()].sort((a, b) => b[1] - a[1]).map(([u]) => u);
}

export const isFormTool = (url) => {
  const u = new URL(url);
  return FORM_TOOLS.test(u.host + u.pathname);
};

/** ページに問い合わせフォームがあるか（入力欄のあるform、または外部フォームの埋め込み） */
export function hasContactForm(html) {
  for (const m of html.matchAll(/<form\b[\s\S]*?<\/form>/gi)) {
    const f = m[0];
    if (/type=["']?search|role=["']?search/i.test(f) && !/<textarea/i.test(f)) continue;
    if (/<textarea|type=["']?email/i.test(f)) return true;
  }
  return /<iframe[^>]+src=["'][^"']*(docs\.google\.com\/forms|form\.run|tayori\.com|formzu|form-mailer|hsforms|forms\.office\.com|jotform|formman)/i.test(
    html
  );
}

/**
 * 院のサイトから、公開メールと問い合わせフォームのURLを探す。
 * トップページのHTMLを渡すと、問い合わせページを最大1ページだけ読む。
 * 戻り値: { emails: string[]（院のドメインかフリーメールのみ）, formUrl, contactPageUrl }
 */
export async function findContacts(topHtml, topUrl) {
  const emails = new Set(emailsIn(topHtml));
  let formUrl = null;
  let contactPageUrl = null;
  for (const link of contactLinks(topHtml, topUrl).slice(0, 2)) {
    if (isFormTool(link)) {
      formUrl ??= link;
      continue;
    }
    let page;
    try {
      page = await getPage(link);
    } catch {
      continue;
    }
    if (!page.html) continue;
    contactPageUrl = page.finalUrl ?? link;
    for (const e of emailsIn(page.html)) emails.add(e);
    if (hasContactForm(page.html)) formUrl ??= contactPageUrl;
    // 問い合わせページから外部フォームへのリンク
    for (const l of contactLinks(page.html, contactPageUrl)) if (isFormTool(l)) formUrl ??= l;
    break;
  }
  if (!formUrl && hasContactForm(topHtml) && CONTACT_LINK.test(htmlToText(topHtml).slice(0, 20000))) formUrl = topUrl;
  return { emails: clinicEmails(emails, topUrl), formUrl, contactPageUrl };
}
