/** 相談フォームを「対応済み」にする（受信箱から消える）。 */
import type { APIRoute } from 'astro';
import { requireAdmin } from '~/lib/auth';
import { createSupabaseAdminClient } from '~/lib/supabase/server';
import { json, isUuid } from '~/lib/http';

export const prerender = false;

export const POST: APIRoute = async ({ params, cookies, locals }) => {
  const { error: authError } = await requireAdmin(cookies, locals as never);
  if (authError) return json({ error: '管理者権限が必要です' }, 403);
  if (!isUuid(params.id)) return json({ error: '相談の指定が不正です' }, 400);
  const admin = createSupabaseAdminClient(locals as never);
  const { error } = await admin.from('consultations').update({ status: 'closed' }).eq('id', params.id);
  if (error) return json({ error: '保存できませんでした' }, 503);
  return json({ success: true });
};
