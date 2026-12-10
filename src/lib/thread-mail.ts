/**
 * 運営⇔出品者／運営⇔買い手 のやり取りをメールで往復させるための共通処理。
 * - 運営の送信: 本文入りのメールを、返信先アドレス付きで送る
 * - 相手の返信: 自分の側（buyer_side / seller_side）だけに見えるメッセージとして記録し、運営に知らせる
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendAdminEmail, sendUserEmail } from '~/lib/notifications';
import { getOrgPrimaryEmail, getUserEmail } from '~/lib/emails/recipients';
import { getSiteUrl } from '~/lib/emails/helpers';
import * as emailTemplates from '~/lib/emails/templates';
import { replyAddress, type ReplySide } from '~/lib/reply-address';

type Locals = unknown;
type ThreadSides = { id: string; buyer_org_id: string; seller_org_id: string; listing_id?: string | null };

export function sideVisibility(side: ReplySide): 'buyer_side' | 'seller_side' {
  return side === 'buyer' ? 'buyer_side' : 'seller_side';
}

/** 運営のメッセージを、相手側に本文入りで送る */
export async function sendOperatorMessage(
  admin: SupabaseClient,
  thread: ThreadSides,
  side: ReplySide,
  body: string,
  locals: Locals
): Promise<void> {
  const orgId = side === 'buyer' ? thread.buyer_org_id : thread.seller_org_id;
  const email = await getOrgPrimaryEmail(admin, orgId);
  if (!email) return;
  const replyTo = await replyAddress(thread.id, side, locals as never);
  const t = emailTemplates.newMessageToUser(getSiteUrl(locals as never), {
    threadId: thread.id,
    body,
    canReply: Boolean(replyTo),
  });
  await sendUserEmail(email, t.subject, t.html, locals as never, { replyTo });
}

/** 出品者・買い手からのメッセージを記録し、運営に知らせる（相手側には見せない） */
export async function recordUserMessage(
  admin: SupabaseClient,
  thread: ThreadSides,
  side: ReplySide,
  params: { body: string; senderUserId: string | null; via: 'site' | 'email' },
  locals: Locals
): Promise<{ id: string; created_at: string } | { error: string }> {
  const { data, error } = await admin
    .from('messages')
    .insert({
      thread_id: thread.id,
      sender_type: side,
      sender_user_id: params.senderUserId,
      body: params.body,
      visible_to: sideVisibility(side),
    })
    .select('id, created_at')
    .single();
  if (error || !data) return { error: error?.message ?? 'insert_failed' };

  const siteUrl = getSiteUrl(locals as never);
  const preview = params.body.length > 120 ? `${params.body.slice(0, 120)}…` : params.body;
  const adminUrl = thread.listing_id
    ? `${siteUrl}/admin/equipment/${thread.listing_id}?thread=${thread.id}`
    : `${siteUrl}/admin/threads/${thread.id}`;
  const a = emailTemplates.newMessageToAdmin({
    threadId: thread.id,
    senderType: side,
    preview: params.via === 'email' ? `（メール返信）${preview}` : preview,
    adminUrl,
  });
  await sendAdminEmail(a.subject, a.html, locals as never);
  return data;
}

/** 送信元アドレスが、その側の組織のメンバーか確かめる。一致した利用者IDを返す */
export async function findOrgMemberByEmail(
  admin: SupabaseClient,
  orgId: string,
  email: string
): Promise<string | null> {
  const target = email.trim().toLowerCase();
  const { data } = await admin.from('profiles').select('id').eq('org_id', orgId).limit(20);
  for (const row of data ?? []) {
    const e = await getUserEmail(admin, row.id);
    if (e && e.toLowerCase() === target) return row.id;
  }
  return null;
}
