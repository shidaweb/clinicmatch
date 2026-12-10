import type { APIRoute } from 'astro';
import { requireAdmin } from '~/lib/auth';
import { createSupabaseAdminClient } from '~/lib/supabase/server';
import { json, readObject, isUuid, cleanText } from '~/lib/http';
import { PROSPECT_STATUS } from '~/lib/prospects';

export const prerender = false;

/** クリニック（prospects）の状態・メモ・配信停止を変える */
export const POST: APIRoute = async ({ params, request, cookies, locals }) => {
  const { profile, error: authError } = await requireAdmin(cookies, locals as never);
  if (authError === 'unauthorized') return json({ error: 'ログインが必要です' }, 401);
  if (authError === 'forbidden') return json({ error: '権限がありません' }, 403);
  const id = params.id;
  if (!isUuid(id)) return json({ error: 'クリニックが見つかりません' }, 404);
  const body = await readObject(request);
  if (!body) return json({ error: '内容を読み取れませんでした' }, 400);
  const admin = createSupabaseAdminClient(locals as never);
  const now = new Date().toISOString();

  if (body.action === 'update') {
    const status = cleanText(body.status);
    if (!(status in PROSPECT_STATUS)) return json({ error: '状態が正しくありません' }, 400);
    const notes = cleanText(body.notes).slice(0, 4000) || null;
    const { error } = await admin.from('prospects').update({ status, notes, updated_at: now }).eq('id', id);
    if (error) return json({ error: '保存できませんでした' }, 500);
    return json({ ok: true });
  }
  if (body.action === 'suppress') {
    const { data: existing } = await admin.from('suppression_list').select('id').eq('prospect_id', id).limit(1);
    if (!existing?.length) {
      const { error } = await admin
        .from('suppression_list')
        .insert({
          prospect_id: id,
          reason: cleanText(body.reason).slice(0, 500) || '運営が停止',
          created_by: profile!.id,
        });
      if (error) return json({ error: '配信停止にできませんでした' }, 500);
    }
    // まだ送っていない案内は取り消す
    await admin
      .from('outreach_log')
      .update({ status: 'cancelled', updated_at: now })
      .eq('prospect_id', id)
      .in('status', ['draft', 'approved']);
    await admin.from('prospects').update({ status: 'do_not_contact', updated_at: now }).eq('id', id);
    return json({ ok: true });
  }
  if (body.action === 'unsuppress') {
    const { error } = await admin.from('suppression_list').delete().eq('prospect_id', id);
    if (error) return json({ error: '解除できませんでした' }, 500);
    await admin
      .from('prospects')
      .update({ status: 'new', updated_at: now })
      .eq('id', id)
      .eq('status', 'do_not_contact');
    return json({ ok: true });
  }
  return json({ error: '操作が正しくありません' }, 400);
};
