-- 0023 美容クリニックのメニューDBと営業（案内）の記録
-- 設計: 美容クリニックのメニューDB 設計（案）、需給獲得の自動化プラン（prospects ほか）
-- 運営（service_role）だけが読み書きする。会員からは見えない。
-- 何度流しても壊れないように if not exists / on conflict で書いている。

-- 1. 見込みクリニック（1院1行）
create table if not exists public.prospects (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'manual' check (source in ('iryou_net','kouseikyoku','manual','member','web')),
  source_id text,                         -- 医療情報ネットのID など
  name text not null,
  corp_name text,                         -- 開設者（法人名）。個人名は保存しない
  postal_code text,
  prefecture text,
  city text,
  address text,                           -- 都道府県から下の住所全体
  phone text,
  website_url text,
  specialties text[] not null default '{}',  -- 標榜診療科目
  is_beauty boolean not null default false,  -- 美容皮膚科・美容外科などを標榜、またはメニューが美容系
  public_email text,                      -- クリニック自身がサイトに公開しているアドレスのみ
  public_email_source_url text,
  refuses_sales boolean not null default false,  -- サイトに「営業お断り」の表記がある
  org_id uuid references public.organizations(id) on delete set null,  -- 会員になったら紐づけ
  status text not null default 'new'
    check (status in ('new','contacted','replied','member','do_not_contact','closed')),
  crawl_status text not null default 'pending'
    check (crawl_status in ('pending','done','no_site','blocked','failed','skipped')),
  crawl_error text,
  last_crawled_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- source_id が null の行（手入力）は重複にならない（null 同士は別扱い）
alter table public.prospects drop constraint if exists prospects_source_uid;
alter table public.prospects add constraint prospects_source_uid unique (source, source_id);
create index if not exists prospects_pref_idx on public.prospects(prefecture, city);
create index if not exists prospects_beauty_idx on public.prospects(is_beauty) where is_beauty;
create index if not exists prospects_crawl_idx on public.prospects(crawl_status, last_crawled_at);

-- 2. 施術メニュー（サイトから読み取ったもの）
create table if not exists public.prospect_menus (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid not null references public.prospects(id) on delete cascade,
  name text not null,                     -- サイト上の表記
  category_slug text references public.categories(slug),
  price_text text,
  price_min int,
  source_url text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  removed_at timestamptz                  -- 再読み取りで見えなくなった日
);
create unique index if not exists prospect_menus_uid on public.prospect_menus(prospect_id, name);
create index if not exists prospect_menus_cat_idx on public.prospect_menus(category_slug) where removed_at is null;

-- 3. 機種辞書（表記ゆれ → メーカー・機種・カテゴリ）
create table if not exists public.equipment_aliases (
  id uuid primary key default gen_random_uuid(),
  alias text not null,                    -- 照合用。小文字・空白なしで保存
  maker text not null,
  model text not null,
  category_slug text not null references public.categories(slug),
  created_at timestamptz not null default now()
);
create unique index if not exists equipment_aliases_alias_uid on public.equipment_aliases(alias);
create index if not exists equipment_aliases_model_idx on public.equipment_aliases(lower(model));

-- 4. 使っている機器（明記 or 推定）
create table if not exists public.prospect_devices (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid not null references public.prospects(id) on delete cascade,
  maker text,
  model text,                             -- 不明ならnull（カテゴリだけ分かる）
  category_slug text references public.categories(slug),
  confidence text not null default 'inferred' check (confidence in ('stated','inferred','confirmed')),
  evidence text,                          -- 根拠になったメニュー名・文
  source_url text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create unique index if not exists prospect_devices_uid
  on public.prospect_devices(prospect_id, coalesce(lower(model), ''), coalesce(category_slug, ''));
create index if not exists prospect_devices_model_idx on public.prospect_devices(lower(model));
create index if not exists prospect_devices_cat_idx on public.prospect_devices(category_slug);

-- 5. 検知の記録（開業・閉院・移転・メニュー追加/消滅）
create table if not exists public.prospect_signals (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid references public.prospects(id) on delete cascade,
  kind text not null check (kind in ('opened','closed','moved','closing_notice','menu_added','menu_removed','device_added','device_removed','other')),
  detail jsonb not null default '{}',
  source text,
  source_url text,
  detected_at timestamptz not null default now(),
  handled_at timestamptz
);
create index if not exists prospect_signals_open_idx on public.prospect_signals(detected_at desc) where handled_at is null;

-- 6. 案内（在庫あります／売れました／ありませんか）
create table if not exists public.outreach_log (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid not null references public.prospects(id) on delete cascade,
  kind text not null check (kind in ('in_stock','sold','wanted','general')),
  channel text not null default 'post' check (channel in ('post','email','phone','form')),
  listing_id uuid references public.listings(id) on delete set null,
  wanted_request_id uuid references public.wanted_requests(id) on delete set null,
  subject text not null,
  body text not null,
  to_name text,                           -- 送付時点の宛名（スナップショット）
  to_postal_code text,
  to_address text,
  to_email text,
  status text not null default 'draft'
    check (status in ('draft','approved','sent','replied','cancelled')),
  created_by uuid references public.profiles(id),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  sent_at timestamptz,
  replied_at timestamptz,
  reply_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 同じ院に同じ機器・同じ種類の案内を二重に作らない（取り消したものは除く）
create unique index if not exists outreach_once_uid on public.outreach_log(
  prospect_id, kind,
  coalesce(listing_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(wanted_request_id, '00000000-0000-0000-0000-000000000000'::uuid)
) where status <> 'cancelled';
create index if not exists outreach_status_idx on public.outreach_log(status, created_at desc);
create index if not exists outreach_prospect_idx on public.outreach_log(prospect_id, created_at desc);

-- 7. 配信停止（院・メール・電話・住所のどれでも）
create table if not exists public.suppression_list (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid references public.prospects(id) on delete cascade,
  email text,
  phone text,
  address_key text,
  reason text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check (prospect_id is not null or email is not null or phone is not null or address_key is not null)
);
create index if not exists suppression_prospect_idx on public.suppression_list(prospect_id);
create index if not exists suppression_email_idx on public.suppression_list(lower(email));

-- 権限: 運営画面は service_role で読む。会員（anon/authenticated）からは一切見えない。
alter table public.prospects enable row level security;
alter table public.prospect_menus enable row level security;
alter table public.equipment_aliases enable row level security;
alter table public.prospect_devices enable row level security;
alter table public.prospect_signals enable row level security;
alter table public.outreach_log enable row level security;
alter table public.suppression_list enable row level security;
revoke all on public.prospects, public.prospect_menus, public.equipment_aliases, public.prospect_devices,
  public.prospect_signals, public.outreach_log, public.suppression_list from anon, authenticated;
grant all on public.prospects, public.prospect_menus, public.equipment_aliases, public.prospect_devices,
  public.prospect_signals, public.outreach_log, public.suppression_list to service_role;

-- 8. 機種辞書の初期データ（主要な美容機器。alias は小文字・空白なし）
insert into public.equipment_aliases (alias, maker, model, category_slug) values
  -- 脱毛
  ('ジェントルマックスプロ', 'Candela', 'GentleMax Pro', 'hair-removal'),
  ('gentlemaxpro', 'Candela', 'GentleMax Pro', 'hair-removal'),
  ('ジェントルマックスプロプラス', 'Candela', 'GentleMax Pro Plus', 'hair-removal'),
  ('gentlemaxproplus', 'Candela', 'GentleMax Pro Plus', 'hair-removal'),
  ('ジェントルレーズ', 'Candela', 'GentleLASE', 'hair-removal'),
  ('gentlelase', 'Candela', 'GentleLASE', 'hair-removal'),
  ('ジェントルヤグ', 'Candela', 'GentleYAG', 'hair-removal'),
  ('メディオスター', 'Asclepion', 'MeDioStar', 'hair-removal'),
  ('medioster', 'Asclepion', 'MeDioStar', 'hair-removal'),
  ('mediostar', 'Asclepion', 'MeDioStar', 'hair-removal'),
  ('メディオスターネクストプロ', 'Asclepion', 'MeDioStar NeXT PRO', 'hair-removal'),
  ('メディオスターnextpro', 'Asclepion', 'MeDioStar NeXT PRO', 'hair-removal'),
  ('mediostarnextpro', 'Asclepion', 'MeDioStar NeXT PRO', 'hair-removal'),
  ('ソプラノアイスプラチナム', 'Alma Lasers', 'Soprano ICE Platinum', 'hair-removal'),
  ('sopranoiceplatinum', 'Alma Lasers', 'Soprano ICE Platinum', 'hair-removal'),
  ('ソプラノチタニウム', 'Alma Lasers', 'Soprano Titanium', 'hair-removal'),
  ('sopranotitanium', 'Alma Lasers', 'Soprano Titanium', 'hair-removal'),
  ('ライトシェアデュエット', 'Lumenis', 'LightSheer DUET', 'hair-removal'),
  ('lightsheerduet', 'Lumenis', 'LightSheer DUET', 'hair-removal'),
  ('スプレンダーx', 'Lumenis', 'Splendor X', 'hair-removal'),
  ('splendorx', 'Lumenis', 'Splendor X', 'hair-removal'),
  ('クラリティ', 'Lutronic', 'Clarity', 'hair-removal'),
  ('クラリティ2', 'Lutronic', 'Clarity II', 'hair-removal'),
  ('ベクタス', 'Cynosure', 'Vectus', 'hair-removal'),
  -- ピコレーザー
  ('ピコシュア', 'Cynosure', 'PicoSure', 'pico-laser'),
  ('picosure', 'Cynosure', 'PicoSure', 'pico-laser'),
  ('ピコシュアプロ', 'Cynosure', 'PicoSure Pro', 'pico-laser'),
  ('picosurepro', 'Cynosure', 'PicoSure Pro', 'pico-laser'),
  ('ピコウェイ', 'Candela', 'PicoWay', 'pico-laser'),
  ('picoway', 'Candela', 'PicoWay', 'pico-laser'),
  ('エンライトン', 'Cutera', 'enlighten', 'pico-laser'),
  ('enlighten', 'Cutera', 'enlighten', 'pico-laser'),
  ('ディスカバリーピコ', 'Quanta System', 'Discovery Pico', 'pico-laser'),
  ('discoverypico', 'Quanta System', 'Discovery Pico', 'pico-laser'),
  ('ピコプラス', 'Lutronic', 'PicoPlus', 'pico-laser'),
  ('picoplus', 'Lutronic', 'PicoPlus', 'pico-laser'),
  ('ピコケア', 'Wontech', 'PicoCare', 'pico-laser'),
  ('picocare', 'Wontech', 'PicoCare', 'pico-laser'),
  -- YAG・Qスイッチ
  ('スペクトラ', 'Lutronic', 'Spectra', 'yag'),
  ('spectra', 'Lutronic', 'Spectra', 'yag'),
  ('メドライトc6', 'Cynosure', 'MedLite C6', 'yag'),
  ('medlitec6', 'Cynosure', 'MedLite C6', 'yag'),
  ('トライビーム', 'ニデック', 'Tri-Beam', 'yag'),
  ('tri-beam', 'ニデック', 'Tri-Beam', 'yag'),
  ('レーザージェネシス', 'Cutera', 'Laser Genesis', 'yag'),
  ('lasergenesis', 'Cutera', 'Laser Genesis', 'yag'),
  -- CO2
  ('エコツー', 'Lutronic', 'eCO2', 'co2'),
  ('eco2', 'Lutronic', 'eCO2', 'co2'),
  ('co2re', 'Candela', 'CO2RE', 'co2'),
  ('コアレ', 'Candela', 'CO2RE', 'co2'),
  -- IPL
  ('m22', 'Lumenis', 'M22', 'ipl'),
  ('ステラm22', 'Lumenis', 'Stellar M22', 'ipl'),
  ('stellarm22', 'Lumenis', 'Stellar M22', 'ipl'),
  ('ライムライト', 'Cutera', 'LimeLight', 'ipl'),
  ('limelight', 'Cutera', 'LimeLight', 'ipl'),
  ('bbl', 'Sciton', 'BBL', 'ipl'),
  ('ルメッカ', 'InMode', 'Lumecca', 'ipl'),
  ('lumecca', 'InMode', 'Lumecca', 'ipl'),
  -- HIFU
  ('ウルセラ', 'Merz', 'Ulthera', 'hifu'),
  ('ulthera', 'Merz', 'Ulthera', 'hifu'),
  ('ウルトラフォーマー', 'Classys', 'Ultraformer', 'hifu'),
  ('ultraformer', 'Classys', 'Ultraformer', 'hifu'),
  ('ウルトラフォーマーmpt', 'Classys', 'Ultraformer MPT', 'hifu'),
  ('ultraformermpt', 'Classys', 'Ultraformer MPT', 'hifu'),
  ('ダブロ', 'Hironic', 'DOUBLO', 'hifu'),
  ('doublo', 'Hironic', 'DOUBLO', 'hifu'),
  ('ソノクイーン', 'Daeyang Medical', 'SONOQUEEN', 'hifu'),
  ('sonoqueen', 'Daeyang Medical', 'SONOQUEEN', 'hifu'),
  ('ウルトラセル', 'Jeisys', 'ULTRAcel', 'hifu'),
  ('ultracel', 'Jeisys', 'ULTRAcel', 'hifu'),
  -- RF・高周波
  ('サーマクール', 'Solta Medical', 'Thermage FLX', 'rf'),
  ('サーマクールflx', 'Solta Medical', 'Thermage FLX', 'rf'),
  ('thermage', 'Solta Medical', 'Thermage FLX', 'rf'),
  ('thermageflx', 'Solta Medical', 'Thermage FLX', 'rf'),
  ('ポテンツァ', 'Jeisys', 'POTENZA', 'rf'),
  ('potenza', 'Jeisys', 'POTENZA', 'rf'),
  ('モフィウス8', 'InMode', 'Morpheus8', 'rf'),
  ('morpheus8', 'InMode', 'Morpheus8', 'rf'),
  ('シルファーム', 'Viol', 'Sylfirm X', 'rf'),
  ('シルファームx', 'Viol', 'Sylfirm X', 'rf'),
  ('sylfirmx', 'Viol', 'Sylfirm X', 'rf'),
  ('ボルニューマ', 'Classys', 'Volnewmer', 'rf'),
  ('volnewmer', 'Classys', 'Volnewmer', 'rf'),
  ('オリジオ', 'Wontech', 'Oligio', 'rf'),
  ('oligio', 'Wontech', 'Oligio', 'rf'),
  ('アグネス', 'Agnes Medical', 'AGNES', 'rf'),
  ('agnes', 'Agnes Medical', 'AGNES', 'rf'),
  -- 痩身・ボディ
  ('クールスカルプティング', 'Allergan Aesthetics', 'CoolSculpting', 'body'),
  ('coolsculpting', 'Allergan Aesthetics', 'CoolSculpting', 'body'),
  ('クールスカルプティングエリート', 'Allergan Aesthetics', 'CoolSculpting Elite', 'body'),
  ('エムスカルプト', 'BTL', 'EMSCULPT', 'body'),
  ('emsculpt', 'BTL', 'EMSCULPT', 'body'),
  ('エムスカルプトネオ', 'BTL', 'EMSCULPT NEO', 'body'),
  ('emsculptneo', 'BTL', 'EMSCULPT NEO', 'body'),
  ('トゥルースカルプ', 'Cutera', 'truSculpt', 'body'),
  ('trusculpt', 'Cutera', 'truSculpt', 'body'),
  ('ヴァンキッシュ', 'BTL', 'Vanquish ME', 'body'),
  ('vanquish', 'BTL', 'Vanquish ME', 'body'),
  ('オンダ', 'DEKA', 'ONDA', 'body'),
  ('onda', 'DEKA', 'ONDA', 'body'),
  -- ピーリング・導入
  ('ハイドラフェイシャル', 'HydraFacial', 'HydraFacial', 'facial-care'),
  ('hydrafacial', 'HydraFacial', 'HydraFacial', 'facial-care'),
  ('ダーマペン4', 'Dermapen World', 'Dermapen 4', 'facial-care'),
  ('dermapen4', 'Dermapen World', 'Dermapen 4', 'facial-care'),
  -- 診断・測定
  ('visia', 'Canfield', 'VISIA', 'diagnostics'),
  ('ビジア', 'Canfield', 'VISIA', 'diagnostics')
on conflict (alias) do nothing;
