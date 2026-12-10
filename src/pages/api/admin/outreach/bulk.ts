import type { APIRoute } from 'astro';
import { requireAdmin } from '~/lib/auth';
import { createSupabaseAdminClient } from '~/lib/supabase/server';
import { json, readObject, isUuid } from '~/lib/http';
import { applyOutreachAction } from '~/lib/prospects';

export const prerender = false;

/** 選んだ案内をまとめて承認・送付済み・取り消しにする */
export const POST: APIRoute = async ({ request, cookies, locals }) => {
  const { profile, error: authError } = await requireAdmin(cookies, locals as never);
  if (authError === 'unauthorized') return json({ error: 'ログインが必要です' }, 401);
  if (authError === 'forbidden') return json({ error: '権限がありません' }, 403);
  const body = await readObject(request);
  if (!body) return json({ error: '内容を読み取れませんでした' }, 400);
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter(isUuid))].slice(0, 500) : [];
  if (!ids.length) return json({ error: '案内を選んでください' }, 400);
  const admin = createSupabaseAdminClient(locals as never);
  const result = await applyOutreachAction(admin, ids, String(body.action ?? ''), profile!.id);
  if (result.error) return json({ error: result.error }, 400);
  return json({ ok: true, updated: result.updated });
};
