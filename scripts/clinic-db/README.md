# クリニックDB（美容クリニックのメニューと機器）

運営画面の「クリニック」「案内」で使うデータを作るスクリプトです。テーブルは `supabase/migrations/0023_clinic_prospects.sql`。

## 準備

1. Supabase の SQL Editor で `0023_clinic_prospects.sql` を実行する
2. リポジトリ直下の `.env` に次があること（`.env` は Git に入りません）
   - `PUBLIC_SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`
   - `ANTHROPIC_API_KEY`（メニューの読み取りに使う。`ant auth login` 済みなら不要）
3. `npm install`（`@anthropic-ai/sdk` を使います）

## 1. 名簿を取り込む（医療情報ネット）

厚生労働省「医療情報ネットのオープンデータ」から、診療所の「施設票」と「診療科・診療時間票」の zip をダウンロードして解凍します。
https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/kenkou_iryou/iryou/newpage_43373.html

```sh
# まず中身の確認だけ（DBには書かない）
node scripts/clinic-db/import-iryou-net.mjs 02-1_clinic_facility_info_20260601.csv 02-2_clinic_speciality_hours_20260601.csv --pref=東京都 --dry-run
# 取り込み
node scripts/clinic-db/import-iryou-net.mjs 02-1_clinic_facility_info_20260601.csv 02-2_clinic_speciality_hours_20260601.csv --pref=東京都
```

- 美容皮膚科・美容外科・形成外科・皮膚科を標榜する診療所だけを入れます（`--all` で全診療所）
- 列名が想定と違うときは、見出しを表示して止まります
- 半年ごとの新しい版を取り込むと、増えた院を「開業」、消えた院を「閉院」として記録します
- 出典表記: 厚生労働省「医療情報ネット」オープンデータ（公共データ利用規約 第1.0版）

## 2. 公式サイトからメニューと機器を読み取る

```sh
# 東京都の100院で試す
node scripts/clinic-db/crawl-menus.mjs --pref=東京都 --limit=100
# 1院だけ（結果を表示するだけで保存しない）
node scripts/clinic-db/crawl-menus.mjs --id=<prospects.id> --dry-run
```

- robots.txt で禁止されたページは読みません。同じサイトへは3秒以上あけ、1院あたり最大5ページです
- ポータルサイトやSNSのURLは読みません
- 機器名は `equipment_aliases`（機種辞書）で正式名にそろえます。辞書にない機種も「サイトに明記」として残ります
- 30日以内に読んだ院は飛ばします（`--recrawl-days` で変更）
- 既定のモデルは `claude-haiku-5-5`。`CLAUDE_MODEL` で変えられます。最後に使ったトークン数を表示します

## 3. 案内（運営画面）

機器ページの「クリニックへの案内」、探している機器の「クリニックに聞く」から候補を選んで下書きを作り、`/admin/outreach` で承認 → 印刷（または宛名CSV）→ 投函後に「送付済み」にします。
配信停止はクリニックのページから。停止した院・30日以内に案内した院・サイトに営業お断りの表記がある院・会員は候補に出ません。
