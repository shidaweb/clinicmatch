import type { APIRoute } from 'astro';
import { requireAdmin } from '~/lib/auth';
import { createSupabaseAdminClient } from '~/lib/supabase/server';
import { json, readObject, isUuid } from '~/lib/http';
import { getSiteUrl } from '~/lib/emails/helpers';
import {
  PROSPECT_COLUMNS,
  blockReason,
  buildDraft,
  canonicalModels,
  contactBlocks,
  isOutreachKind,
  loadDraftSource,
  postalLabel,
  type ProspectRow,
} from '~/lib/prospects';

export const prerender = false;

/** 選んだクリニックへの案内の下書きを作る（送らない。承認は /admin/outreach で） */
export const POST: APIRoute = async ({ request, cookies, locals }) => {
  const { profile, error: authError } = await requireAdmin(cookies, locals as never);
  if (authError === 'unauthorized') return json({ error: 'ログインが必要です' }, 401);
  if (authError === 'forbidden') return json({ error: '権限がありません' }, 403);
  const body = await readObject(request);
  if (!body) return json({ error: '内容を読み取れませんでした' }, 400);
  const kind = body.kind;
  if (!isOutreachKind(kind) || kind === 'general') return json({ error: '案内の種類が正しくありません' }, 400);
  const listingId = isUuid(body.listing_id) ? body.listing_id : null;
  const wantedId = isUuid(body.wanted_request_id) ? body.wanted_request_id : null;
  if ((kind === 'wanted') !== Boolean(wantedId) || (kind !== 'wanted' && !listingId))
    return json({ error: '案内の元になる機器が正しくありません' }, 400);
  const ids = Array.isArray(body.prospect_ids) ? [...new Set(body.prospect_ids.filter(isUuid))] : [];
  if (!ids.length) return json({ error: 'クリニックを選んでください' }, 400);
  if (ids.length > 200) return json({ error: '一度に作れるのは200院までです' }, 400);

  const admin = createSupabaseAdminClient(locals as never);
  const src = await loadDraftSource(admin, { listingId, wantedId });
  if (!src.listing && !src.wanted) return json({ error: '機器が見つかりません' }, 404);

  const { data: prospects, error } = await admin.from('prospects').select(PROSPECT_COLUMNS).in('id', ids);
  if (error) return json({ error: 'クリニックを読めませんでした' }, 500);
  const blocks = await contactBlocks(admin, ids);
  const item = src.listing ?? src.wanted;
  const models = new Set(
    (await canonicalModels(admin, item?.maker ?? null, item?.model ?? null)).map((m) => m.toLowerCase())
  );
  const { data: devices } = models.size
    ? await admin.from('prospect_devices').select('prospect_id, model, confidence').in('prospect_id', ids)
    : { data: [] as { prospect_id: string; model: string | null; confidence: string }[] };

  const siteUrl = getSiteUrl(locals as never);
  const rows: Record<string, unknown>[] = [];
  let skipped = 0;
  for (const p of (prospects ?? []) as ProspectRow[]) {
    if (blockReason(p, blocks.get(p.id) ?? null)) {
      skipped += 1;
      continue;
    }
    const device = (devices ?? []).find((d) => d.prospect_id === p.id && d.model && models.has(d.model.toLowerCase()));
    const draft = buildDraft(
      kind,
      p,
      { sameModel: Boolean(device), stated: device ? device.confidence !== 'inferred' : false },
      src,
      siteUrl
    );
    rows.push({
      prospect_id: p.id,
      kind,
      channel: 'post',
      listing_id: listingId,
      wanted_request_id: wantedId,
      subject: draft.subject,
      body: draft.body,
      to_name: `${p.name} 院長先生`,
      to_postal_code: p.postal_code,
      to_address: postalLabel({ ...p, postal_code: null }),
      to_email: p.public_email,
      status: 'draft',
      created_by: profile!.id,
    });
  }
  let created = 0;
  for (const row of rows) {
    // 同じ院・同じ機器・同じ種類の案内がすでにあれば一意制約で弾かれるので数えない
    const { error: insertError } = await admin.from('outreach_log').insert(row);
    if (!insertError) created += 1;
    else skipped += 1;
  }
  return json({ ok: true, created, skipped });
};
