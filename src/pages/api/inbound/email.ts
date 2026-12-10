/**
 * 返信メールの受け口。Cloudflare Email Worker（workers/email-inbound）から呼ばれる。
 * POST JSON { to, from, text }、ヘッダー x-inbound-secret に INBOUND_EMAIL_SECRET。
 */
import type { APIRoute } from 'astro';
import { createSupabaseAdminClient } from '~/lib/supabase/server';
import { inboundSecret, parseReplyAddress, stripQuotedReply } from '~/lib/reply-address';
import { findOrgMemberByEmail, recordUserMessage } from '~/lib/thread-mail';

export const prerender = false;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

export const POST: APIRoute = async ({ request, locals }) => {
  const secret = inboundSecret(locals as never);
  if (!secret || request.headers.get('x-inbound-secret') !== secret) return json({ error: 'forbidden' }, 403);

  const payload = (await request.json().catch(() => null)) as { to?: string; from?: string; text?: string } | null;
  if (!payload?.to || !payload.from) return json({ error: 'bad_request' }, 400);

  const target = await parseReplyAddress(payload.to, locals as never);
  if (!target) return json({ error: 'unknown_address' }, 404);

  const body = stripQuotedReply(String(payload.text ?? '')).slice(0, 10000);
  if (!body) return json({ error: 'empty' }, 422);

  const admin = createSupabaseAdminClient(locals as never);
  const { data: thread } = await admin
    .from('threads')
    .select('id, buyer_org_id, seller_org_id, listing_id, status')
    .eq('id', target.threadId)
    .maybeSingle();
  if (!thread) return json({ error: 'thread_not_found' }, 404);
  if (thread.status === 'closed') return json({ error: 'thread_closed' }, 409);

  const orgId = target.side === 'buyer' ? thread.buyer_org_id : thread.seller_org_id;
  const fromEmail = /<([^>]+)>/.exec(payload.from)?.[1] ?? payload.from;
  const senderUserId = await findOrgMemberByEmail(admin, orgId, fromEmail);
  if (!senderUserId) return json({ error: 'sender_not_member' }, 403);

  const result = await recordUserMessage(
    admin,
    thread,
    target.side,
    { body, senderUserId, via: 'email' },
    locals
  );
  if ('error' in result) return json({ error: result.error }, 500);
  return json({ success: true, id: result.id });
};
