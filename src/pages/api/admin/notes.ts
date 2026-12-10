/** 案件ページの社内メモ。crm_cases / crm_activities（kind=note）に記録する。状態・担当・期限は触らない。 */
import type { APIRoute } from 'astro';
import { requireAdmin } from '~/lib/auth';
import { createSupabaseAdminClient } from '~/lib/supabase/server';
import { json, readObject, isUuid, cleanText } from '~/lib/http';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, locals }) => {
  const { profile, error: authError } = await requireAdmin(cookies, locals as never);
  if (authError) return json({ error: '管理者権限が必要です' }, 403);
  const body = await readObject(request);
  const listingId = body?.listing_id;
  const note = cleanText(body?.body);
  if (!isUuid(listingId)) return json({ error: '機器の指定が不正です' }, 400);
  if (!note || note.length > 10000) return json({ error: 'メモを入力してください' }, 400);

  const admin = createSupabaseAdminClient(locals as never);
  let { data: crmCase } = await admin.from('crm_cases').select('id').eq('listing_id', listingId).maybeSingle();
  if (!crmCase) {
    const created = await admin.from('crm_cases').insert({ listing_id: listingId }).select('id').single();
    if (created.error) {
      // 同時に作られた場合はもう一度読む
      const again = await admin.from('crm_cases').select('id').eq('listing_id', listingId).maybeSingle();
      crmCase = again.data;
    } else crmCase = created.data;
  }
  if (!crmCase) return json({ error: 'メモを保存できませんでした' }, 503);

  const { error } = await admin.from('crm_activities').insert({
    case_id: crmCase.id,
    actor_id: profile!.id,
    request_id: crypto.randomUUID(),
    kind: 'note',
    body: note,
    occurred_at: new Date().toISOString(),
  });
  if (error) return json({ error: 'メモを保存できませんでした' }, 503);
  return json({ success: true });
};
