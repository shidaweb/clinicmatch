-- 機種辞書（equipment_aliases）に、東京都の美容クリニック100院の読み取りで多かった機種の別名を足す。
-- alias は scripts/clinic-db/lib.mjs の normalizeAlias と同じ形（NFKC・小文字・空白と「・」なし）で入れる。
insert into public.equipment_aliases (alias, maker, model, category_slug) values
  -- ダーマペン（「4」と書かれていないものは Dermapen としてまとめる）
  ('ダーマペン', 'Dermapen World', 'Dermapen', 'facial-care'),
  ('dermapen', 'Dermapen World', 'Dermapen', 'facial-care'),
  -- ジェネシス
  ('ジェネシス', 'Cutera', 'Laser Genesis', 'yag'),
  ('genesis', 'Cutera', 'Laser Genesis', 'yag'),
  -- enlighten SR
  ('enlightensr', 'Cutera', 'enlighten SR', 'pico-laser'),
  ('エンライトンsr', 'Cutera', 'enlighten SR', 'pico-laser'),
  -- ステラM22（フォトフェイシャルM22 など）
  ('フォトフェイシャルm22', 'Lumenis', 'Stellar M22', 'ipl'),
  ('フォトフェイシャルステラm22', 'Lumenis', 'Stellar M22', 'ipl'),
  -- ジェネオX
  ('geneox', 'Lumenis', 'GeneO X', 'facial-care'),
  ('ジェネオx', 'Lumenis', 'GeneO X', 'facial-care'),
  ('ジェネオエックス', 'Lumenis', 'GeneO X', 'facial-care'),
  -- DENSITY
  ('density', 'Jeisys', 'DENSITY', 'rf'),
  ('デンシティ', 'Jeisys', 'DENSITY', 'rf'),
  -- AcuPulse
  ('acupulse', 'Lumenis', 'AcuPulse', 'co2'),
  ('アキュパルス', 'Lumenis', 'AcuPulse', 'co2'),
  -- Vbeam
  ('vbeam', 'Candela', 'Vbeam', 'others'),
  ('vビーム', 'Candela', 'Vbeam', 'others'),
  ('vビームレーザー', 'Candela', 'Vbeam', 'others'),
  ('vbeamprima', 'Candela', 'Vbeam Prima', 'others'),
  ('vビームプリマ', 'Candela', 'Vbeam Prima', 'others'),
  -- Fraxel
  ('fraxel', 'Solta Medical', 'Fraxel', 'others'),
  ('フラクセル', 'Solta Medical', 'Fraxel', 'others'),
  -- Sofwave
  ('sofwave', 'Sofwave Medical', 'Sofwave', 'hifu'),
  ('ソフウェーブ', 'Sofwave Medical', 'Sofwave', 'hifu'),
  -- INDIBA
  ('indiba', 'INDIBA', 'INDIBA', 'rf'),
  ('インディバ', 'INDIBA', 'INDIBA', 'rf'),
  -- ULTRAcel Q+
  ('ultracelq+', 'Jeisys', 'ULTRAcel Q+', 'hifu'),
  ('ウルトラセルq+', 'Jeisys', 'ULTRAcel Q+', 'hifu'),
  -- Ultraformer III
  ('ultraformeriii', 'Classys', 'Ultraformer III', 'hifu'),
  ('ウルトラフォーマーiii', 'Classys', 'Ultraformer III', 'hifu'),
  ('ウルトラフォーマー3', 'Classys', 'Ultraformer III', 'hifu'),
  -- miraDry
  ('miradry', 'Sientra', 'miraDry', 'others'),
  ('ミラドライ', 'Sientra', 'miraDry', 'others'),
  -- Soprano ICE
  ('sopranoice', 'Alma Lasers', 'Soprano ICE', 'hair-removal'),
  ('ソプラノアイス', 'Alma Lasers', 'Soprano ICE', 'hair-removal'),
  -- GentleLASE Pro
  ('gentlelasepro', 'Candela', 'GentleLASE Pro', 'hair-removal'),
  ('ジェントルレーズプロ', 'Candela', 'GentleLASE Pro', 'hair-removal'),
  ('ジェントルレースプロ', 'Candela', 'GentleLASE Pro', 'hair-removal'),
  -- LightSheer
  ('lightsheer', 'Lumenis', 'LightSheer', 'hair-removal'),
  ('ライトシェア', 'Lumenis', 'LightSheer', 'hair-removal'),
  -- Splendor X（表記ゆれ）
  ('splenderx', 'Lumenis', 'Splendor X', 'hair-removal'),
  -- StarWalker
  ('starwalker', 'Fotona', 'StarWalker', 'yag'),
  ('スターウォーカー', 'Fotona', 'StarWalker', 'yag'),
  -- Liftera V
  ('lifterav', 'Asterasys', 'Liftera V', 'hifu'),
  ('リフテラv', 'Asterasys', 'Liftera V', 'hifu'),
  -- InMode
  ('インモードフォーマ', 'InMode', 'Forma', 'rf'),
  ('インモードミニfx', 'InMode', 'Mini FX', 'rf'),
  -- Endermologie
  ('endermologie', 'LPG Systems', 'Endermologie', 'body'),
  ('エンダモロジー', 'LPG Systems', 'Endermologie', 'body'),
  ('エンダーモロジー', 'LPG Systems', 'Endermologie', 'body')
on conflict (alias) do nothing;
