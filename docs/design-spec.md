# クリニックマッチ｜デザイン実装指示書（Clinical Spec）

> 見た目・構成・マークアップの正典。システム仕様（DB・認証・フロー）は `docs/spec.md` を正とする。
> 改訂：2026-10-20（全面リデザイン「Clinical Spec」。旧版の明朝・ローズ・金ヘアラインは廃止）

---

## 0. 絶対ルール

1. **URL は 1 本も変更しない。** パスの追加・改名・リダイレクトは禁止。
2. **各ページ日本語の `<h1>` は 1 つ。** 以降 h2 → h3 の順で、レベルを飛ばさない。英語の装飾ラベル（MARKETPLACE 等）は置かない。
3. 色・角丸・影・書体は **第 2 章のトークンだけ** を使う。新しい色を足すときはトークンに追加してから使う。
4. 匿名・仲介・「連絡先は合意後に開示」を一貫して明示する。公開ページに組織名・番地・連絡先を出さない。
5. **日本語の改行位置は品質要件。** 語の途中での改行（「送／ります」）や、行末に 1〜2 文字だけ残る改行は欠陥として扱う（第 3 章）。

---

## 1. デザインの方向

**美容医療機器のカタログのような精度感。** 陶器のような白地に、深いスクラブ・インク色。差し色はレーザーの「ビーム」1 色だけ。

- 派手さは 1 か所に集中させる：**トップの「波長スペクトラム」**（`SpectrumIndex.astro`）。カテゴリを実際の波長の位置に並べた索引で、表示時に一度だけビームが走る。
- それ以外の画面は静かで整理された実務 UI。箱を重ねず、余白・ヘアライン・タイポで構造を作る。
- 数字（価格・年式・件数・型番・波長）は Archivo で組み、スペック表のように揃える。
- 機器の写真が無いときも「空白」や「生成イメージ」を出さない。**代替パネル（DeviceArt）** で、その出品が何かを伝える（第 5 章）。

---

## 2. トークン（`src/styles/tokens.css`）

### 2.1 色

| 役割 | 変数 | 値 | Tailwind |
|---|---|---|---|
| ページ地 | `--porcelain` | #F3F5F4 | `bg-porcelain` |
| 面（カード・入力） | `--surface` | #FFFFFF | `bg-surface` |
| 淡い面・帯 | `--mist` / `--mist-deep` | #E7EDEB / #D3DEDB | `bg-mist` |
| 罫線 | `--line` / `--line-strong` | #D9E1DF / #B9C7C4 | `border-line` / `border-line-strong` |
| 文字・濃色帯 | `--ink` / `--ink-2` | #0F2A30 / #183A41 | `text-ink` `bg-ink` |
| サブ文字 | `--ink-soft` | #4A6168 | `text-ink-soft` |
| キャプション（補助のみ） | `--ink-mute` | #687C82 | `text-ink-mute` |
| ビーム（主要アクション） | `--beam` / `--beam-deep` | #DB3A5F / #B8264A | `bg-beam` `text-beam-deep` |
| 価格・予算 | `--price` | = `--ink` | `color: var(--price)` |
| 濃色帯上の発光（装飾のみ） | `--beam-glow` | #FF6B86 | — |
| 淡いビーム面 | `--beam-tint` | #FDE7EC | `bg-beam-tint` |
| 安心・保守あり・公開中 | `--mint-bg` / `--mint-ink` | #DDF1EA / #1E6A55 | `bg-mint-bg text-mint-ink` |
| 買いたい・審査中 | `--amber-bg` / `--amber-ink` | #FBECCE / #855400 | `bg-amber-bg text-amber-ink` |
| エラー・差し戻し | `--color-danger` / `--color-danger-bg` | #B4232F / #FCE8E8 | `text-dangerDeep bg-dangerBg` |

- 旧トークン名（`--cream --ivory --blush --rose --rose-deep --plum --plum-soft --gold --sage`）は新パレットへの**互換エイリアス**。新規コードでは使わない。
- 文字は純黒を使わず `--ink`。
- **ビームは「押せる主要アクション」だけ**に使う（ヘッダーの「相談する」＋その画面の主要ボタン 1 つまで）。価格・手順の番号・リンク・検索ボタンには使わない。価格は `--price`（インク）を Archivo の太字で組み、色ではなく書体と大きさで目立たせる。
  - 参考：Refero Styles の Airbnb（差し色はロゴ・検索・主要な 1 アクションだけ）と Brex（差し色は主要 CTA 専用）。2026-10-26 改訂。

### 2.2 書体

| 役割 | 書体 | 指定 |
|---|---|---|
| 和文・本文・見出し | Zen Kaku Gothic New（400/500/700/900） | 既定・`font-heading` |
| 数字・価格・年式・件数・型番・波長 | Archivo（可変 wdth/wght） | `.num` / `font-num` |

読み込みは `Layout.astro` の Google Fonts `<link>`。見出しは `palt`（約物詰め）。明朝は使わない。

| 要素 | PC / SP | 太さ | 行間 |
|---|---|---|---|
| トップ H1 | 60 / 32–36px | 900 | 1.28 |
| ページ H1 | 34 / 26px | 700 | 1.45 |
| セクション h2（`cm-section-title`） | 28 / 22px | 700 | 1.45 |
| h3 | 19 / 17px | 700 | 1.5 |
| 本文 | 15–17 / 14–15px | 400 | 1.8–1.9 |
| 補助 | 12–13px | 400–700 | 1.7 |

### 2.3 形・影・動き

- 角丸：大きな面 `--radius-lg` 14px／カード `--radius-md` 10px／ボタン・入力 `--radius-sm` 8px／タグ `--radius-xs` 4px。**ピル型ボタンは使わない。**
- 影：`--shadow-soft`（トップの浮く検索）／`--shadow-float`（写真に浮かぶカード・ボトムシート）。**それ以外の面（カード・価格パネル・フォームの枠）は影なし＋罫線。** ホバーでも影や浮き上がりは付けず、罫線を濃くする・機種名に下線を出すだけにする（Refero：Airbnb「一覧カードに影を付けない」、Brex・Intercom「影ではなく罫線と面の色で区切る」）。`--shadow-lift` は使わない。
- 動き：`--ease-out`、`--dur-fast` 160ms、`--dur-base` 280ms。
  - 自動で動くのは **トップのヒーロー入場（1 回）とスペクトラムのビーム（1 回）だけ**。セクションごとのフェードインは入れない。
  - 操作への応答（押下・タブ・アコーディオン・シート開閉・画像読み込み完了）は動かしてよい。
  - `prefers-reduced-motion` では全体で動きを止める（tailwind.css）。
- 幅：`--max-content` 1160px。左右余白 PC 24px / SP 16px。セクション縦余白 PC 64–72px / SP 44–52px。

---

## 3. 日本語の改行

- 全体に `word-break: auto-phrase`（文節改行）、見出しに `text-wrap: balance`、本文に `text-wrap: pretty` を指定済み（tailwind.css）。
- 2 行で読ませたい見出し・リードは、文節ごとに `<span class="nb">…</span>`（inline-block）で包み、**PC でも SP でもちょうど 2 行**になるよう文量を設計する。SP（390px）で `.nb` 1 つが 1 行に収まらない長さなら文言を短くする。
- 数字と単位は離さない：`成約事例<span class="num">7</span>件` のように、空白を挟まない。
- 確認は PC（1440）と SP（390）の両方で行う。固定幅の列で見出しの末尾が切れていないかも見る。

---

## 4. 部品（`src/assets/styles/tailwind.css` の `cm-*`）

- ボタン：`cm-btn-primary`（ビーム）／`cm-btn-dark`（インク：検索・確定）／`cm-btn-secondary`（枠）／`cm-btn-ghost`／`cm-btn-line`（LINE）／小 `cm-btn-sm`。高さ 48px。末尾に「→」を付けない。
- タグ：`cm-tag-sell` `cm-tag-buy` `cm-tag-done` `cm-tag-sage` `cm-tag-neutral`
- タブ：`cm-segment` / `cm-segment-active`（インク塗り）。群は `cm-market-tabs`。
- 入力：`cm-input` / `cm-label`。`<select>` は全体スタイル。
- 面：`cm-card` / `cm-card-interactive` / `cm-list-item`
- セクション見出し：`cm-section-head` + `cm-section-title`（h2）+ `cm-section-lead`
- リンク：`cm-link`（インクの文字＋下線。ビームにしない）
- ロゴ：`Logo.astro`（売り手・買い手の 2 点をビームが結ぶマーク＋ワードマーク）。`tone="light"` は濃色地用。

### 共通シェル
- `widgets/Header.astro`：白・下ヘアライン・スクロールで半透明＋影。PC は中央ナビ（現在地にビームの下線）、右に「マイページ／ログイン」と「相談する」。1023px 以下はメニューボタン→右からのシート。下部バーがある画面では、SP のヘッダーに「相談する」を出さない（下部バー中央と重複するため）。
- `widgets/Footer.astro`：インク地。上段にブランド文＋相談 CTA、4 列のリンク、運営・姉妹サービス、コピーライト。
- `BottomActionBar.astro`：1023px 以下で表示。さがす／売りたい／**相談する（中央の丸）**／LINE／マイページ。機器詳細では、価格＋主要ボタンの固定バーが下部バーの代わりになる（2 本重ねない）。
- `ConsultBlock.astro`：写真（医師と看護師）＋見出し＋安心ポイント 3 つ＋相談・LINE。各ページ下部（`metadata.showConsultBlock: false` で非表示）。

---

## 5. 画像と代替

- **出品写真**は切らない（`object-fit: contain`）。装飾写真は `cover`。
- `EquipmentPhoto.astro`：写真の下に常に `DeviceArt` を敷く枠。写真が無い・壊れている・遅いときは代替パネルが見え、読めたらフェードで重なる（レイアウトは動かない）。
- `DeviceArt.astro`：方眼の地＋カテゴリの機器シルエット（`lib/device-glyphs.ts`）＋波長の読み（`lib/category-visuals.ts`）＋銘板（メーカー・機種・年式）。左上に「写真未登録」などの状態。カード内では `plate={false}`。
- クライアント JS でカードを組むときは `lib/device-art-html.ts`（`equipmentPhotoHtml` / `bindEquipmentPhotos`）。スタイルは `styles/media.css`。
- 生成のカテゴリ画像（`/images/categories/*`）を**出品の代替として使わない**（実物と誤認させない）。
- 装飾写真（Adobe Stock ライセンス済み）：`/images/stock/hero-treatment-*` `doctor-nurse-*` `clinic-team-*` `young-doctors-*` `reception-*` `nurse-profile-*`。**人物が写る写真は日本人のみ**を使う。読めないときは枠に `is-empty` を付けて方眼の地に落とす。

---

## 6. ページの型

- 公開ページ上部：パンくず → H1 → リード（最大 2 行）。
- 一覧（`/cases`）：タブ（在庫／買いたい／成約事例）＋ PC 左固定フィルタ／SP ボトムシート＋カード（在庫）／行リスト（成約）。
- 詳細（`/cases/[slug]`）：H1 は機器名。左に写真、右に価格パネル（所在地は都道府県＋市区町村まで、匿名・合意後開示の注記）。「この先の進め方」は番号付きの手順（実際の順序があるときだけ番号を使う）。
- フォーム：1 カラム（最大 640–720px）＋ PC 右に安心パネル。送信バーは SP で画面下に固定（下部バーの上：`bottom: calc(64px + env(safe-area-inset-bottom))`）。
- マイページ：PC 左サイドナビ／SP 上部タブ。ステータスの色：公開中＝mint、審査中＝amber、差し戻し＝danger、下書き・終了＝neutral。

---

## 7. アクセシビリティ

- コントラスト：本文は `--ink` / `--ink-soft`。`--ink-mute` は 12px 以上の補助のみ。
- `:focus-visible` はビームの 2px アウトライン。アイコンのみのボタンには `aria-label` / `sr-only`。
- 状態は色だけで示さない（タグに文字を入れる）。フォームのエラーは文字＋`aria-invalid`。

## 8. 受入チェックリスト

- [ ] URL が従来どおり。各ページに日本語 H1 が 1 つ。
- [ ] 色・角丸・影・書体が第 2 章のトークンのみ。ピル型ボタン・明朝・金ヘアラインが残っていない。
- [ ] PC（1440）と SP（390）で、語の途中の改行・1〜2 文字の孤立行・見出しの見切れ・横スクロールがない。
- [ ] 写真の無い出品が DeviceArt で表示され、写真の読み込み失敗でも崩れない。
- [ ] 自動の動きはトップのヒーローとスペクトラムだけ。`prefers-reduced-motion` で止まる。
- [ ] 「出品・購入を相談する」がフッター・各ページ下部・SP 下部バーから常に辿れる。
