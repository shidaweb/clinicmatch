import { createSupabaseAdminClient } from '~/lib/supabase/server';
import { categoryName } from '~/lib/categories';

/**
 * 成約事例タブに並べる1行。サイトに置いた成約事例の記事（src/content/cases）と、
 * DBで売れた日時（listings.sold_at）が入った出品の両方をこの形にそろえる。
 */
export interface DoneCaseEntry {
  key: string;
  href: string;
  title: string;
  category: string;
  categoryLabel: string;
  manufacturedDate: string; // "YYYY-MM"、分からなければ空
  transactionDate: string; // "YYYY-MM"
  priceRange?: string;
  priceLabel: string;
  manufacturer?: string;
  model?: string;
  sold: boolean;
}

type SoldRow = {
  id: string;
  category_slug: string;
  maker: string | null;
  model: string | null;
  manufacture_year: number | null;
  manufacture_month: number | null;
  asking_price: number | null;
  sold_at: string;
};

const MAN = 10_000;

/** 掲載価格を幅で出す（守秘のため正確な額は出さない）。 */
export function askingPriceBand(price: number | null | undefined): string | undefined {
  if (!price || price <= 0) return undefined;
  if (price < 100 * MAN) return '100万円未満';
  if (price < 1000 * MAN) return `${Math.floor(price / (100 * MAN)) * 100}万円台`;
  return `${(Math.floor(price / (1000 * MAN)) * 1000).toLocaleString('ja-JP')}万円台`;
}

function tokyoYearMonth(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date(iso));
  const y = parts.find((p) => p.type === 'year')?.value ?? '';
  const m = parts.find((p) => p.type === 'month')?.value ?? '';
  return y && m ? `${y}-${m}` : '';
}

/**
 * 売れた日時が入った出品（売約済み）。売れた出品は公開の読み取り権限では見えないので、
 * サーバー側で必要な列だけを読む。出品者・所在地・個体の詳細は出さない。
 */
export async function fetchSoldListingCases(
  locals: Parameters<typeof createSupabaseAdminClient>[0]
): Promise<DoneCaseEntry[]> {
  try {
    const admin = createSupabaseAdminClient(locals);
    const { data, error } = await admin
      .from('listings')
      .select('id,category_slug,maker,model,manufacture_year,manufacture_month,asking_price,sold_at')
      .not('sold_at', 'is', null)
      .order('sold_at', { ascending: false })
      .limit(200);
    if (error || !data) return [];
    return (data as SoldRow[]).map((row) => {
      const made = row.manufacture_year
        ? row.manufacture_month
          ? `${row.manufacture_year}-${String(row.manufacture_month).padStart(2, '0')}`
          : String(row.manufacture_year)
        : '';
      return {
        key: `sold-${row.id}`,
        href: '/reports/sold-equipment-2026',
        title: [row.maker, row.model].filter(Boolean).join(' ') || '機器',
        category: row.category_slug,
        categoryLabel: categoryName(row.category_slug),
        manufacturedDate: made,
        transactionDate: tokyoYearMonth(row.sold_at),
        priceRange: askingPriceBand(row.asking_price),
        priceLabel: '掲載価格帯',
        manufacturer: row.maker ?? undefined,
        model: row.model ?? undefined,
        sold: true,
      };
    });
  } catch {
    return [];
  }
}
