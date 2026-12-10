import type { APIRoute } from 'astro';
import { requireAdmin } from '~/lib/auth';
import { createSupabaseAdminClient } from '~/lib/supabase/server';
import { json, readObject, isUuid, cleanText } from '~/lib/http';
import { applyOutreachAction } from '~/lib/prospects';

export const prerender = false;

/** 案内1通の編集・承認・送付済み・返信あり・取り消し */
export const POST: APIRoute = async ({ params, request, cookies, locals }) => {
  const { profile, error: authError } = await requireAdmin(cookies, locals as never);
  if (authError === 'unauthorized') return json({ error: 'ログインが必要です' }, 401);
  if (authError === 'forbidden') return json({ error: '権限がありません' }, 403);
  if (!isUuid(params.id)) return json({ error: '案内が見つかりません' }, 404);
  const body = await readObject(request);
  if (!body) return json({ error: '内容を読み取れませんでした' }, 400);
  const admin = createSupabaseAdminClient(locals as never);

  if (body.action === 'edit') {
    const subject = cleanText(body.subject).slice(0, 200);
    const text = cleanText(body.body).slice(0, 8000);
    if (!subject || !text) return json({ error: '件名と本文を入れてください' }, 400);
    const { error } = await admin
      .from('outreach_log')
      .update({ subject, body: text, updated_at: new Date().toISOString() })
      .eq('id', params.id)
      .in('status', ['draft', 'approved']);
    if (error) return json({ error: '保存できませんでした' }, 500);
    return json({ ok: true });
  }
  const result = await applyOutreachAction(
    admin,
    [params.id],
    String(body.action ?? ''),
    profile!.id,
    cleanText(body.reply_note)
  );
  if (result.error) return json({ error: result.error }, 400);
  return json({ ok: true, updated: result.updated });
};
