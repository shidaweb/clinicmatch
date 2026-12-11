import { getEnv } from '~/lib/env';
import { getSiteUrl } from '~/lib/emails/helpers';

type RuntimeLocals = {
  runtime?: {
    env?: Record<string, string | undefined>;
  };
};

/**
 * 運営向けのSlack通知（#clinicmatch-通知）。
 * Webhook URLは Cloudflare Pages の環境変数 SLACK_WEBHOOK_URL（シークレット）に置き、リポジトリには書かない。
 * 未設定・失敗しても本来の処理（登録・相談の受付）は止めない。
 */
export async function notifySlack(
  title: string,
  lines: Array<string | null | undefined | false>,
  adminPath: string | null,
  locals?: unknown
): Promise<boolean> {
  const env = locals as RuntimeLocals | undefined;
  const url = getEnv('SLACK_WEBHOOK_URL', env);
  if (!url.startsWith('https://hooks.slack.com/')) return false;

  // 引用ブロック（行頭の >）だけは残す
  const body = lines.filter(Boolean).map((l) => slackEscape(String(l)).replace(/^&gt;/gm, '>'));
  if (adminPath) body.push(`<${getSiteUrl(env as never)}${adminPath}|運営画面で開く>`);
  const text = `*${slackEscape(title)}*\n${body.join('\n')}`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) console.error('[slack] webhook error', res.status);
    return res.ok;
  } catch (e) {
    console.error('[slack] send error', e);
    return false;
  }
}

export function slackEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 相談本文をSlackの引用ブロックにする（長すぎる場合だけ切る） */
export function quote(s: string | null | undefined, max = 2000): string {
  const t = (s ?? '').trim();
  const cut = t.length > max ? `${t.slice(0, max)}…（続きは運営画面）` : t;
  return cut
    .split('\n')
    .map((l) => `>${l}`)
    .join('\n');
}

export function shorten(s: string | null | undefined, max = 80): string {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}
