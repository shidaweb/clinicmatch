import type { APIRoute } from 'astro';
import { getProfile } from '~/lib/auth';
import { createSupabaseAdminClient, createSupabaseServerClient } from '~/lib/supabase/server';
import { recordUserMessage, sendOperatorMessage } from '~/lib/thread-mail';
import { resolveSenderType } from '~/lib/threads';

export const prerender = false;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const POST: APIRoute = async ({ params, request, cookies, locals }) => {
  const profile = await getProfile(cookies, locals as never);
  if (!profile) return json({ error: 'ログインが必要です' }, 401);

  const threadId = params.id;
  if (!threadId) return json({ error: 'スレッドIDが必要です' }, 400);

  const body = (await request.json()) as Record<string, unknown>;
  const messageBody = String(body.body ?? '').trim();
  if (!messageBody) return json({ error: 'メッセージを入力してください' }, 400);

  const supabase = createSupabaseServerClient(cookies, locals as never);

  const { data: thread } = await supabase
    .from('threads')
    .select('id, buyer_org_id, seller_org_id, listing_id, status')
    .eq('id', threadId)
    .single();

  if (!thread) return json({ error: 'スレッドが見つかりません' }, 404);
  if (thread.status === 'closed') return json({ error: 'このスレッドは終了しています' }, 400);

  const senderType = resolveSenderType(profile.org_id, thread, profile.role === 'admin');
  if (!senderType) return json({ error: 'このスレッドに投稿する権限がありません' }, 403);

  const admin = createSupabaseAdminClient(locals as never);

  // 出品者・買い手の投稿は運営だけが読む（当事者同士は直接やり取りしない）
  if (senderType !== 'operator') {
    const result = await recordUserMessage(
      admin,
      thread,
      senderType,
      { body: messageBody, senderUserId: profile.id, via: 'site' },
      locals
    );
    if ('error' in result) return json({ error: result.error }, 400);
    return json({ success: true, message: result });
  }

  const visibleTo = body.visible_to
    ? (String(body.visible_to) as 'all' | 'buyer_side' | 'seller_side')
    : 'all';

  const { data: message, error } = await supabase
    .from('messages')
    .insert({
      thread_id: threadId,
      sender_type: 'operator',
      sender_user_id: profile.id,
      body: messageBody,
      visible_to: visibleTo,
    })
    .select('id, created_at')
    .single();

  if (error) return json({ error: error.message }, 400);

  // 運営の連絡は本文入りで送り、そのメールに返信すれば記録に残る
  if (visibleTo === 'all' || visibleTo === 'buyer_side') {
    await sendOperatorMessage(admin, thread, 'buyer', messageBody, locals);
  }
  if (visibleTo === 'all' || visibleTo === 'seller_side') {
    await sendOperatorMessage(admin, thread, 'seller', messageBody, locals);
  }

  return json({ success: true, message });
};
