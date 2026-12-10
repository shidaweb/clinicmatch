/** 美容クリニックのメニューDB（prospects）と案内（outreach_log）の共通処理。運営画面専用。 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { categoryName } from '~/lib/categories';

export const OUTREACH_KINDS = {
  in_stock: 'こんな在庫あります',
  sold: 'こんな在庫売れました',
  wanted: 'こんな在庫ありませんか',
  general: 'その他のご案内',
} as const;
export type OutreachKind = keyof typeof OUTREACH_KINDS;
export const isOutreachKind = (v: unknown): v is OutreachKind => typeof v === 'string' && v in OUTREACH_KINDS;

export const OUTREACH_CHANNELS: Record<string, string> = {
  post: '郵送',
  email: 'メール',
  phone: '電話',
  form: 'フォーム',
};
export const OUTREACH_STATUS: Record<string, string> = {
  draft: '下書き',
  approved: '承認済み・送付待ち',
  sent: '送付済み',
  replied: '返信あり',
  cancelled: '取り消し',
};
export const PROSPECT_STATUS: Record<string, string> = {
  new: '未接触',
  contacted: '案内済み',
  replied: '返信あり',
  member: '会員',
  do_not_contact: '連絡しない',
  closed: '閉院',
};
export const CRAWL_STATUS: Record<string, string> = {
  pending: '未読み取り',
  done: '読み取り済み',
  no_site: 'サイトなし',
  blocked: '読み取り不可（規約・robots）',
  failed: '読み取り失敗',
  skipped: '対象外',
};
export const CONFIDENCE: Record<string, string> = { stated: 'サイトに明記', inferred: '推定', confirmed: '確認済み' };

/** 同じ院への案内は30日に1回まで */
export const OUTREACH_INTERVAL_DAYS = 30;

export const OPERATOR_FOOTER = [
  '――――――――――',
  'クリニックマッチ（中古美容医療機器の売買仲介）',
  '運営：あるそら株式会社',
  '〒299-4301 千葉県長生郡一宮町一宮9264-11',
  'https://clinicmatch.org',
  '今後このようなご案内が不要な場合は、お手数ですが https://clinicmatch.org/contact から「案内不要」とお知らせください。すぐに停止いたします。',
].join('\n');

/** 機種名の照合用。全角半角をそろえ、小文字にし、空白と中黒を除く */
export function normalizeAlias(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s・･®™]/g, '');
}

export type ProspectRow = {
  id: string;
  name: string;
  corp_name: string | null;
  postal_code: string | null;
  prefecture: string | null;
  city: string | null;
  address: string | null;
  phone: string | null;
  website_url: string | null;
  public_email: string | null;
  /** migration 0025 で追加。未適用のDBでは undefined */
  contact_form_url?: string | null;
  refuses_sales: boolean;
  status: string;
  org_id: string | null;
};
// contact_form_url（0025）が未適用でも読めるように全列を取る
export const PROSPECT_COLUMNS = '*';

/** 案内に使える連絡手段。郵送は住所があれば */
export function contactMeans(p: {
  address?: string | null;
  public_email?: string | null;
  contact_form_url?: string | null;
}) {
  return { post: Boolean(p.address), email: Boolean(p.public_email), form: Boolean(p.contact_form_url) };
}

export type Candidate = {
  prospect: ProspectRow;
  reason: string;
  sameModel: boolean;
  evidence: string | null;
  stated: boolean;
  /** 案内できない理由（あればチェック不可） */
  blocked: string | null;
};

type Subject = { category_slug: string; maker: string | null; model: string | null; prefecture: string | null };

/** 機種名（表記ゆれ込み）を辞書で正式な機種名にそろえる */
export async function canonicalModels(
  admin: SupabaseClient,
  maker: string | null,
  model: string | null
): Promise<string[]> {
  const names = new Set<string>();
  if (model) names.add(model);
  const key = normalizeAlias(model);
  if (key) {
    const { data } = await admin.from('equipment_aliases').select('model').eq('alias', key);
    for (const row of data ?? []) names.add(row.model);
    const { data: byModel } = await admin
      .from('equipment_aliases')
      .select('model')
      .ilike('model', model ?? '');
    for (const row of byModel ?? []) names.add(row.model);
  }
  void maker;
  return [...names];
}

/**
 * 案内先の候補を探す。
 * - in_stock: 同じカテゴリの施術をしている院（同じ機種を使っている院を先に）
 * - sold / wanted: 同じ機種を使っている院。いなければ同じカテゴリの院
 */
export async function findCandidates(
  admin: SupabaseClient,
  kind: OutreachKind,
  subject: Subject,
  limit = 300
): Promise<{ candidates: Candidate[]; models: string[]; error: string | null }> {
  const models = await canonicalModels(admin, subject.maker, subject.model);
  const byProspect = new Map<
    string,
    { sameModel: boolean; evidence: string | null; stated: boolean; reason: string }
  >();

  if (models.length) {
    const orFilter = models.map((m) => `model.ilike."${m.replace(/["\\]/g, '')}"`).join(',');
    const { data, error } = await admin
      .from('prospect_devices')
      .select('prospect_id, model, confidence, evidence')
      .or(orFilter)
      .limit(2000);
    if (error)
      return { candidates: [], models, error: '候補を取得できませんでした（migration 0023 が未適用かもしれません）' };
    for (const d of data ?? []) {
      byProspect.set(d.prospect_id, {
        sameModel: true,
        evidence: d.evidence,
        stated: d.confidence !== 'inferred',
        reason: `${d.model}を使用（${CONFIDENCE[d.confidence] ?? d.confidence}）`,
      });
    }
  }
  const needCategory = kind === 'in_stock' || byProspect.size === 0;
  if (needCategory && subject.category_slug) {
    const { data, error } = await admin
      .from('prospect_menus')
      .select('prospect_id, name')
      .eq('category_slug', subject.category_slug)
      .is('removed_at', null)
      .limit(3000);
    if (error)
      return { candidates: [], models, error: '候補を取得できませんでした（migration 0023 が未適用かもしれません）' };
    for (const m of data ?? []) {
      if (byProspect.has(m.prospect_id)) continue;
      byProspect.set(m.prospect_id, {
        sameModel: false,
        evidence: m.name,
        stated: false,
        reason: `${categoryName(subject.category_slug)}の施術あり`,
      });
    }
  }
  const ids = [...byProspect.keys()];
  if (!ids.length) return { candidates: [], models, error: null };

  const prospects: ProspectRow[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin
      .from('prospects')
      .select(PROSPECT_COLUMNS)
      .in('id', ids.slice(i, i + 200));
    prospects.push(...((data ?? []) as ProspectRow[]));
  }
  const blockedMap = await contactBlocks(
    admin,
    prospects.map((p) => p.id)
  );

  const candidates = prospects.map((p) => {
    const hit = byProspect.get(p.id)!;
    return { prospect: p, ...hit, blocked: blockReason(p, blockedMap.get(p.id) ?? null) };
  });
  candidates.sort(
    (a, b) =>
      Number(Boolean(a.blocked)) - Number(Boolean(b.blocked)) ||
      Number(b.sameModel) - Number(a.sameModel) ||
      Number(b.prospect.prefecture === subject.prefecture) - Number(a.prospect.prefecture === subject.prefecture) ||
      (a.prospect.prefecture ?? '').localeCompare(b.prospect.prefecture ?? '')
  );
  return { candidates: candidates.slice(0, limit), models, error: null };
}

/** 配信停止・直近の案内を院ごとに調べる */
export async function contactBlocks(admin: SupabaseClient, prospectIds: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const since = new Date(Date.now() - OUTREACH_INTERVAL_DAYS * 86_400_000).toISOString();
  for (let i = 0; i < prospectIds.length; i += 200) {
    const chunk = prospectIds.slice(i, i + 200);
    const [sup, recent] = await Promise.all([
      admin.from('suppression_list').select('prospect_id').in('prospect_id', chunk),
      admin
        .from('outreach_log')
        .select('prospect_id, status, created_at')
        .in('prospect_id', chunk)
        .in('status', ['draft', 'approved', 'sent', 'replied'])
        .gte('created_at', since),
    ]);
    for (const r of recent.data ?? []) result.set(r.prospect_id, `${OUTREACH_INTERVAL_DAYS}日以内に案内あり`);
    for (const r of sup.data ?? []) if (r.prospect_id) result.set(r.prospect_id, '配信停止');
  }
  return result;
}

export function blockReason(p: ProspectRow, fromLists: string | null): string | null {
  if (p.status === 'do_not_contact') return '連絡しない';
  if (p.status === 'closed') return '閉院';
  if (p.refuses_sales) return 'サイトに営業お断りの表記';
  if (p.org_id || p.status === 'member') return '会員（通常の通知で届きます）';
  if (fromLists) return fromLists;
  if (!p.address) return '住所なし';
  return null;
}

const yenBand = (v: number | null | undefined) => {
  if (!v) return null;
  if (v < 1_000_000) return `${Math.max(1, Math.floor(v / 100_000)) * 10}万円台`;
  return `${Math.floor(v / 1_000_000) * 100}万円台`;
};

export type DraftSource = {
  listing?: {
    id: string;
    category_slug: string;
    maker: string | null;
    model: string | null;
    manufacture_year: number | null;
    asking_price: number | null;
    location_prefecture: string | null;
  } | null;
  wanted?: {
    id: string;
    category_slug: string;
    maker: string | null;
    model: string | null;
    budget: number | null;
    area_prefecture: string | null;
  } | null;
  soldPrice?: number | null;
};

/** 下書きの件名と本文。売り手・買い手の名前は出さない。効能・効果の表現は使わない。 */
export function buildDraft(
  kind: OutreachKind,
  prospect: Pick<ProspectRow, 'name'>,
  candidate: Pick<Candidate, 'sameModel' | 'stated'>,
  src: DraftSource,
  siteUrl = 'https://clinicmatch.org'
): { subject: string; body: string } {
  const item = src.listing ?? src.wanted;
  const machine = [item?.maker, item?.model].filter(Boolean).join(' ') || categoryName(item?.category_slug ?? '');
  const category = categoryName(item?.category_slug ?? '');
  const seen =
    candidate.sameModel && candidate.stated
      ? `貴院のホームページで${item?.model ?? machine}による施術をご案内されているのを拝見し、`
      : `貴院のホームページで${category}の施術をご案内されているのを拝見し、`;
  const head = [
    `${prospect.name}`,
    '院長先生',
    '',
    '突然のご案内を失礼いたします。中古の美容医療機器の売買を仲介する「クリニックマッチ」です。',
    seen,
  ];
  let subject = '';
  let lines: string[] = [];

  if (kind === 'in_stock' && src.listing) {
    const l = src.listing;
    subject = `【クリニックマッチ】${machine}の中古在庫のご案内`;
    lines = [
      ...head.slice(0, -1),
      `${head.at(-1)}次の機器が出品されていることをお知らせします。`,
      '',
      `・機器：${machine}`,
      ...(l.manufacture_year ? [`・製造年：${l.manufacture_year}年`] : []),
      `・希望価格：${l.asking_price ? `${l.asking_price.toLocaleString('ja-JP')}円（税別）` : '応相談'}`,
      ...(l.location_prefecture ? [`・所在地：${l.location_prefecture}`] : []),
      '',
      `詳しくはこちら：${siteUrl}/listings/${l.id}`,
      '',
      'ご関心がありましたら、上のページの「問い合わせる」からお知らせください。出品者とのやり取りは運営が間に入って進めます。買い手の方に手数料はかかりません。',
    ];
  } else if (kind === 'sold' && src.listing) {
    const l = src.listing;
    const band = yenBand(src.soldPrice ?? l.asking_price);
    subject = `【クリニックマッチ】${machine}の成約のお知らせ`;
    lines = [
      ...head.slice(0, -1),
      `${head.at(-1)}ご案内をお送りしました。`,
      '',
      `先日、クリニックマッチで${machine}${l.manufacture_year ? `（${l.manufacture_year}年製）` : ''}の売買が成立しました。${band ? `成約価格は${band}です。` : ''}`,
      '',
      '使う機会が減った機器や、買い替えのご予定がある機器がありましたら、相場を無料でお伝えします。出品は無料で、手数料は売買が成立したときだけ成約額の6%（税別）です。',
      '',
      `売りたい方へ：${siteUrl}/contact/sell`,
    ];
  } else if (kind === 'wanted' && src.wanted) {
    const w = src.wanted;
    subject = `【クリニックマッチ】${machine}を探しているクリニックがあります`;
    lines = [
      ...head.slice(0, -1),
      `${head.at(-1)}ご案内をお送りしました。`,
      '',
      `いま、${machine}を探しているクリニックがあります${w.area_prefecture ? `（${w.area_prefecture}）` : ''}。${w.budget ? `ご予算は${yenBand(w.budget)}です。` : ''}`,
      '',
      '買い替えのご予定や、使う機会が減った機器がありましたら、お譲りいただけないでしょうか。相場を無料でお伝えします。手数料は売買が成立したときだけ成約額の6%（税別）で、買い手とのやり取りは運営が間に入って進めます。',
      '',
      `売りたい方へ：${siteUrl}/contact/sell`,
    ];
  } else {
    subject = '【クリニックマッチ】中古美容医療機器の売買仲介のご案内';
    lines = [...head.slice(0, -1), `${head.at(-1)}ご案内をお送りしました。`, '', `サービスの詳細：${siteUrl}`];
  }
  return { subject, body: [...lines, '', OPERATOR_FOOTER].join('\n') };
}

export function postalLabel(p: Pick<ProspectRow, 'postal_code' | 'prefecture' | 'city' | 'address'>): string {
  const addr =
    p.address && p.prefecture && p.address.startsWith(p.prefecture)
      ? p.address
      : [p.prefecture, p.city, p.address].filter(Boolean).join('');
  return [p.postal_code ? `〒${p.postal_code}` : '', addr].filter(Boolean).join(' ');
}

/** 案内の元になる出品・探している機器を読み込む（売れましたは成約価格も） */
export async function loadDraftSource(
  admin: SupabaseClient,
  ids: { listingId: string | null; wantedId: string | null }
): Promise<DraftSource> {
  if (ids.listingId) {
    const { data: listing } = await admin
      .from('listings')
      .select('id, category_slug, maker, model, manufacture_year, asking_price, location_prefecture')
      .eq('id', ids.listingId)
      .maybeSingle();
    let soldPrice: number | null = null;
    if (listing) {
      const { data: agreements } = await admin.from('mediation_agreements').select('id').eq('listing_id', listing.id);
      const agreementIds = (agreements ?? []).map((a) => a.id);
      if (agreementIds.length) {
        const { data: deals } = await admin
          .from('deals')
          .select('agreed_price, status')
          .in('mediation_agreement_id', agreementIds)
          .not('agreed_price', 'is', null);
        soldPrice = deals?.[0]?.agreed_price ?? null;
      }
    }
    return { listing: listing ?? null, soldPrice };
  }
  if (ids.wantedId) {
    const { data: wanted } = await admin
      .from('wanted_requests')
      .select('id, category_slug, maker, model, budget, area_prefecture')
      .eq('id', ids.wantedId)
      .maybeSingle();
    return { wanted: wanted ?? null };
  }
  return {};
}

const TRANSITIONS: Record<string, { from: string[]; to: string }> = {
  approve: { from: ['draft'], to: 'approved' },
  unapprove: { from: ['approved'], to: 'draft' },
  sent: { from: ['approved'], to: 'sent' },
  replied: { from: ['sent'], to: 'replied' },
  cancel: { from: ['draft', 'approved'], to: 'cancelled' },
};

/**
 * 案内の状態を進める。承認は運営（admin）だけができ、承認者と日時を残す。
 * 送付済みにするときは、配信停止になった院を最後にもう一度はじく。
 */
export async function applyOutreachAction(
  admin: SupabaseClient,
  ids: string[],
  action: string,
  actorId: string,
  replyNote = ''
): Promise<{ updated: number; error: string | null }> {
  const t = TRANSITIONS[action];
  if (!t) return { updated: 0, error: '操作が正しくありません' };
  const now = new Date().toISOString();
  const { data: rows, error } = await admin
    .from('outreach_log')
    .select('id, prospect_id, status')
    .in('id', ids)
    .in('status', t.from);
  if (error) return { updated: 0, error: '案内を読めませんでした' };
  let targets = rows ?? [];
  if (action === 'approve' || action === 'sent') {
    const { data: sup } = await admin
      .from('suppression_list')
      .select('prospect_id')
      .in('prospect_id', [...new Set(targets.map((r) => r.prospect_id))]);
    const stopped = new Set((sup ?? []).map((s) => s.prospect_id));
    targets = targets.filter((r) => !stopped.has(r.prospect_id));
  }
  if (!targets.length) return { updated: 0, error: null };
  const patch: Record<string, unknown> = { status: t.to, updated_at: now };
  if (action === 'approve') Object.assign(patch, { approved_by: actorId, approved_at: now });
  if (action === 'unapprove') Object.assign(patch, { approved_by: null, approved_at: null });
  if (action === 'sent') patch.sent_at = now;
  if (action === 'replied') Object.assign(patch, { replied_at: now, reply_note: replyNote.slice(0, 2000) || null });
  const targetIds = targets.map((r) => r.id);
  const { error: updateError } = await admin.from('outreach_log').update(patch).in('id', targetIds);
  if (updateError) return { updated: 0, error: '更新できませんでした' };
  const prospectIds = [...new Set(targets.map((r) => r.prospect_id))];
  if (action === 'sent')
    await admin
      .from('prospects')
      .update({ status: 'contacted', updated_at: now })
      .in('id', prospectIds)
      .eq('status', 'new');
  if (action === 'replied')
    await admin
      .from('prospects')
      .update({ status: 'replied', updated_at: now })
      .in('id', prospectIds)
      .in('status', ['new', 'contacted']);
  return { updated: targetIds.length, error: null };
}
