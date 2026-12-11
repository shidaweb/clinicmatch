/**
 * 「よく使われている機器」（会員向け /account/market?view=devices）の集計。
 * 美容クリニックの公式サイトから読み取った機種（prospect_devices）を、機種ごとの院数で数える。
 * 院の名前・所在地・連絡先は返さない（数だけ）。
 */
import { categoryName } from '~/lib/categories';

/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase のクエリビルダーを受け渡すだけ */
type Admin = { from: (t: string) => any };
/* eslint-enable @typescript-eslint/no-explicit-any */

export type DeviceRow = { model: string; maker: string | null; category: string; clinics: number };
type Raw = { prospect_id: string; maker: string | null; model: string; category_slug: string | null; prospects: { prefecture: string | null; city: string | null } };

// 1万行ほどを読むので、同じ Worker の中では30分使い回す
let cache: { at: number; rows: Raw[] } | null = null;
const TTL = 30 * 60 * 1000;

async function loadRaw(admin: Admin): Promise<Raw[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.rows;
  const build = () =>
    admin
      .from('prospect_devices')
      .select('prospect_id, maker, model, category_slug, prospects!inner(prefecture, city)', { count: 'exact' })
      .not('model', 'is', null)
      .eq('prospects.is_beauty', true)
      .order('id');
  const first = await build().range(0, 999);
  if (first.error) throw first.error;
  const total = first.count ?? first.data.length;
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, Math.ceil(total / 1000) - 1) }, (_, i) => build().range((i + 1) * 1000, (i + 2) * 1000 - 1))
  );
  const rows = [...first.data, ...rest.flatMap((r) => {
    if (r.error) throw r.error;
    return r.data;
  })] as Raw[];
  cache = { at: Date.now(), rows };
  return rows;
}

/** 機種ごとの導入院数（多い順）。pref を渡すとその都道府県だけ。category でカテゴリを絞る */
export async function loadDeviceRanking(admin: Admin, opts: { pref?: string; city?: string; category?: string } = {}) {
  const raw = await loadRaw(admin);
  // 都道府県を選んだときの市区町村の選択肢（機種が分かった院が多い順）。
  // 院が特定できないよう、3院未満の市区町村は選べないようにする

  const cityCount = new Map<string, Set<string>>();
  if (opts.pref)
    for (const r of raw)
      if (r.prospects?.prefecture === opts.pref && r.prospects.city) {
        const set = cityCount.get(r.prospects.city) ?? new Set();
        set.add(r.prospect_id);
        cityCount.set(r.prospects.city, set);
      }
  const cities = [...cityCount.entries()]
    .map(([name, set]) => ({ name, clinics: set.size }))
    .filter((c) => c.clinics >= 3)
    .sort((a, b) => b.clinics - a.clinics || a.name.localeCompare(b.name, 'ja'));
  const byModel = new Map<string, { model: string; maker: string | null; cats: Map<string, number>; clinics: Set<string> }>();
  const allClinics = new Set<string>();
  for (const r of raw) {
    if (opts.pref && r.prospects?.prefecture !== opts.pref) continue;
    if (opts.city && cities.some((c) => c.name === opts.city) && r.prospects?.city !== opts.city) continue;
    if (opts.category && r.category_slug !== opts.category) continue;
    allClinics.add(r.prospect_id);
    const key = r.model.trim().toLowerCase();
    const m = byModel.get(key) ?? { model: r.model.trim(), maker: r.maker, cats: new Map(), clinics: new Set() };
    m.clinics.add(r.prospect_id);
    if (!m.maker && r.maker) m.maker = r.maker;
    if (r.category_slug) m.cats.set(r.category_slug, (m.cats.get(r.category_slug) ?? 0) + 1);
    byModel.set(key, m);
  }
  const rows: DeviceRow[] = [...byModel.values()]
    .map((m) => {
      const cat = [...m.cats.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      return { model: m.model, maker: m.maker, category: cat ? categoryName(cat) : '—', clinics: m.clinics.size };
    })
    .sort((a, b) => b.clinics - a.clinics || a.model.localeCompare(b.model, 'ja'));
  return { rows, clinics: allClinics.size, cities };
}
