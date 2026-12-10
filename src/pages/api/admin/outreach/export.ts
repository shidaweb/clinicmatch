import type { APIRoute } from 'astro';
import { requireAdmin } from '~/lib/auth';
import { createSupabaseAdminClient } from '~/lib/supabase/server';

export const prerender = false;

const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

/** 承認済みの郵送の案内を宛名CSVで出す（宛名ラベル・郵送代行用） */
export const GET: APIRoute = async ({ cookies, locals, url }) => {
  const { error: authError } = await requireAdmin(cookies, locals as never);
  if (authError) return new Response('権限がありません', { status: authError === 'unauthorized' ? 401 : 403 });
  const status = url.searchParams.get('status') === 'sent' ? 'sent' : 'approved';
  const admin = createSupabaseAdminClient(locals as never);
  const { data, error } = await admin
    .from('outreach_log')
    .select('id, kind, to_name, to_postal_code, to_address, subject, body, approved_at')
    .eq('status', status)
    .eq('channel', 'post')
    .order('approved_at', { ascending: true })
    .limit(2000);
  if (error) return new Response('読み込めませんでした', { status: 500 });
  const header = ['案内ID', '郵便番号', '住所', '宛名', '件名', '本文'];
  const lines = [header.map(cell).join(',')];
  for (const r of data ?? [])
    lines.push([r.id, r.to_postal_code, r.to_address, r.to_name, r.subject, r.body].map(cell).join(','));
  const date = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  return new Response('﻿' + lines.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="clinicmatch-outreach-${date}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
};
