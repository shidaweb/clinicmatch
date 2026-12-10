-- 0026: 代表メニュー（同じ条件の施術）のタグと、エリア相場の集計
-- 何度流しても同じ結果になる（idempotent）。
--
-- prospect_menus の各メニューに、AI（scripts/clinic-db/tag-menus.mjs）が次を付ける：
--   std_item      代表メニューのコード（src/data/std-items.json）。当てはまらなければ null
--   std_sessions  そのメニューの回数（「5回セット」なら 5）
--   std_area      部位（全身・顔・ワキ など、サイトの表記を短く）
--   std_price     代表メニュー1回ぶんの料金（円）。セット料金は回数で割る。
--                 1ショット・1mm あたりなど1回の料金にならないものは null
--   std_tagged_at タグを付けた日時（null ならまだ見ていない）

alter table public.prospect_menus
  add column if not exists std_item text,
  add column if not exists std_sessions int,
  add column if not exists std_area text,
  add column if not exists std_price int,
  add column if not exists std_tagged_at timestamptz;

create index if not exists prospect_menus_std_item_idx
  on public.prospect_menus(std_item) where removed_at is null and std_item is not null;

-- エリア相場：代表メニュー p_item の料金を、院ごとに1つ（いちばん安いもの）にして集計する。
--   p_pref が null → 都道府県ごと、p_pref を渡す → その都道府県の市区町村ごと
--   clinics … そのエリアの美容クリニック（読み取り済み）の数
--   n       … そのメニューの料金が分かった院の数
--   national_* … 全国の値（どの行も同じ）
-- 対象は is_beauty かつ crawl_status = 'done' の院だけ。
create or replace function public.menu_area_stats(p_item text, p_pref text default null)
returns table (
  area text,
  clinics int,
  n int,
  median numeric,
  p25 numeric,
  p75 numeric,
  national_n int,
  national_median numeric,
  national_p25 numeric,
  national_p75 numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select p.id, p.prefecture, coalesce(p.city, '（市区町村不明）') as city
    from prospects p
    where p.is_beauty and p.crawl_status = 'done' and p.prefecture is not null
  ),
  prices as (
    select b.id, b.prefecture, b.city, min(m.std_price) as price
    from base b
    join prospect_menus m on m.prospect_id = b.id
    where m.std_item = p_item and m.std_price > 0 and m.removed_at is null
    group by b.id, b.prefecture, b.city
  ),
  nat as (
    select count(*)::int as n,
      percentile_cont(0.5) within group (order by price) as med,
      percentile_cont(0.25) within group (order by price) as q1,
      percentile_cont(0.75) within group (order by price) as q3
    from prices
  ),
  areas as (
    select case when p_pref is null then b.prefecture else b.city end as area, count(*)::int as clinics
    from base b
    where p_pref is null or b.prefecture = p_pref
    group by 1
  ),
  stats as (
    select case when p_pref is null then x.prefecture else x.city end as area,
      count(*)::int as n,
      percentile_cont(0.5) within group (order by x.price) as med,
      percentile_cont(0.25) within group (order by x.price) as q1,
      percentile_cont(0.75) within group (order by x.price) as q3
    from prices x
    where p_pref is null or x.prefecture = p_pref
    group by 1
  )
  select a.area, a.clinics, coalesce(s.n, 0), round(s.med::numeric), round(s.q1::numeric), round(s.q3::numeric),
    nat.n, round(nat.med::numeric), round(nat.q1::numeric), round(nat.q3::numeric)
  from areas a
  left join stats s on s.area = a.area
  cross join nat
  order by a.clinics desc, a.area;
$$;

revoke all on function public.menu_area_stats(text, text) from public, anon, authenticated;
grant execute on function public.menu_area_stats(text, text) to service_role;
