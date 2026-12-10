/**
 * reply+...@reply.clinicmatch.org に届いた返信メールを、サイトの /api/inbound/email に渡す
 * Cloudflare Email Worker。Email Routing の「Send to a Worker」で、このWorkerを宛先にする。
 *
 * 必要な設定（wrangler secret / vars）:
 *   INBOUND_EMAIL_SECRET … Pages 側と同じ値
 *   INBOUND_URL          … https://clinicmatch.org/api/inbound/email
 *   FALLBACK_TO          … 取り込めなかったメールの転送先（運営の受信箱。Email Routing で認証済みのアドレス）
 *
 * 取りこぼし対策: 送信元が登録メールと違う、引用だけで本文が空、やり取りが終了済み、
 * サイトが落ちている等で取り込めなかったときは、差し戻さずに運営の受信箱へ転送する。
 */
import PostalMime from 'postal-mime';

interface Env {
  INBOUND_EMAIL_SECRET: string;
  INBOUND_URL: string;
  FALLBACK_TO?: string;
}

async function fallback(message: ForwardableEmailMessage, env: Env, reason: string): Promise<void> {
  if (env.FALLBACK_TO) {
    const headers = new Headers({ 'X-Clinicmatch-Inbound': reason });
    await message.forward(env.FALLBACK_TO, headers);
    return;
  }
  message.setReject('このアドレスには返信できません。クリニックマッチのマイページからご連絡ください。');
}

export default {
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    let status = 0;
    try {
      const parsed = await PostalMime.parse(message.raw);
      const text = parsed.text ?? (parsed.html ?? '').replace(/<[^>]+>/g, ' ');
      const res = await fetch(env.INBOUND_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-inbound-secret': env.INBOUND_EMAIL_SECRET },
        body: JSON.stringify({ to: message.to, from: message.from, text, attachments: parsed.attachments?.length ?? 0 }),
      });
      status = res.status;
      if (res.ok) {
        // 添付は今は取り込まないので、添付付きは運営にも転送して見落とさないようにする
        if ((parsed.attachments?.length ?? 0) > 0 && env.FALLBACK_TO) {
          await message.forward(env.FALLBACK_TO, new Headers({ 'X-Clinicmatch-Inbound': 'recorded-with-attachments' }));
        }
        return;
      }
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      await fallback(message, env, err.error ?? `http-${status}`);
    } catch (e) {
      await fallback(message, env, status ? `http-${status}` : 'site-unreachable');
    }
  },
};
