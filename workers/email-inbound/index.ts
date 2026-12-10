/**
 * reply+...@reply.clinicmatch.org に届いた返信メールを、サイトの /api/inbound/email に渡す
 * Cloudflare Email Worker。Email Routing の「Send to a Worker」で、このWorkerを宛先にする。
 *
 * 必要な設定（wrangler secret / vars）:
 *   INBOUND_EMAIL_SECRET … Pages 側と同じ値
 *   INBOUND_URL          … https://clinicmatch.org/api/inbound/email
 */
import PostalMime from 'postal-mime';

interface Env {
  INBOUND_EMAIL_SECRET: string;
  INBOUND_URL: string;
}

export default {
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    const parsed = await PostalMime.parse(message.raw);
    const text = parsed.text ?? (parsed.html ?? '').replace(/<[^>]+>/g, ' ');
    const res = await fetch(env.INBOUND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-inbound-secret': env.INBOUND_EMAIL_SECRET },
      body: JSON.stringify({ to: message.to, from: message.from, text }),
    });
    if (res.status === 403 || res.status === 404) {
      message.setReject('このアドレスには返信できません。クリニックマッチのマイページからご連絡ください。');
      return;
    }
    if (!res.ok) throw new Error(`inbound failed: ${res.status}`);
  },
};
