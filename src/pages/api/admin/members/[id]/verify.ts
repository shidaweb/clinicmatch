/** 会員（組織）を確認済みにする。法人番号・インボイス登録番号を運営が確認したあとに押す。 */
import type { APIRoute } from 'astro';
import { requireAdmin } from '~/lib/auth';
import { createSupabaseAdminClient } from '~/lib/supabase/server';
import { json, isUuid } from '~/lib/http';

export const prerender = false;

export const POST: APIRoute = async ({ params, cookies, locals }) => {
  const { error: authError } = await requireAdmin(cookies, locals as never);
  if (authError) return json({ error: '管理者権限が必要です' }, 403);
  if (!isUuid(params.id)) return json({ error: '会員の指定が不正です' }, 400);
  const admin = createSupabaseAdminClient(locals as never);
  const { error } = await admin
    .from('organizations')
    .update({ verified_at: new Date().toISOString() })
    .eq('id', params.id)
    .is('verified_at', null);
  if (error) return json({ error: '保存できませんでした' }, 503);
  return json({ success: true });
};
