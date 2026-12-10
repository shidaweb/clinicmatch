/**
 * 通知メールの返信先アドレス。
 * reply+<threadId>.<b|s>.<署名>@<REPLY_DOMAIN> の形で、返信がどのやり取りのどちら側かを表す。
 */
import { getEnv } from '~/lib/env';

type Locals = { runtime?: { env?: Record<string, string | undefined> } };
export type ReplySide = 'buyer' | 'seller';

async function sign(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(mac))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function inboundSecret(locals?: Locals): string {
  return getEnv('INBOUND_EMAIL_SECRET', locals);
}

/** 返信用アドレス。秘密鍵が未設定なら null（通常のnoreplyで送る） */
export async function replyAddress(threadId: string, side: ReplySide, locals?: Locals): Promise<string | null> {
  const secret = inboundSecret(locals);
  if (!secret) return null;
  const domain = getEnv('REPLY_DOMAIN', locals) || 'reply.clinicmatch.org';
  const s = side === 'buyer' ? 'b' : 's';
  return `reply+${threadId}.${s}.${await sign(secret, `${threadId}.${s}`)}@${domain}`;
}

/** 受信したアドレスを検証して、やり取りと送り手の側を返す */
export async function parseReplyAddress(
  address: string,
  locals?: Locals
): Promise<{ threadId: string; side: ReplySide } | null> {
  const secret = inboundSecret(locals);
  const match = /reply\+([0-9a-f-]{36})\.([bs])\.([0-9a-f]{16})@/i.exec(address);
  if (!secret || !match) return null;
  const [, threadId, s, sig] = match;
  if ((await sign(secret, `${threadId}.${s.toLowerCase()}`)) !== sig.toLowerCase()) return null;
  return { threadId, side: s.toLowerCase() === 'b' ? 'buyer' : 'seller' };
}

/** メール本文から引用部分と署名の手前までを取り出す */
export function stripQuotedReply(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (
      t.startsWith('>') ||
      /^On .+wrote:$/.test(t) ||
      /^\d{4}[年/].+[:：]$/.test(t) ||
      /^-{2,}\s*$/.test(t) ||
      /^-{2,}\s*Original Message\s*-{2,}$/i.test(t) ||
      /^-{2,}\s*元のメッセージ\s*-{2,}$/.test(t) ||
      /^From: .+/.test(t) ||
      /^差出人[:：]/.test(t)
    )
      break;
    out.push(line);
  }
  return out.join('\n').trim();
}
