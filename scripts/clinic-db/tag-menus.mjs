// 施術メニューに「代表メニュー」のタグを付ける（エリア相場の集計用）
//
// 例: 「医療脱毛 全身（顔・VIO除く）5回 198,000円」→ std_item=hr-body, 回数 5, 1回 39,600円
// 代表メニューの一覧は src/data/std-items.json。
//
//   node scripts/clinic-db/tag-menus.mjs --dry-run --limit=200     # 書き込まずに結果を表示
//   node scripts/clinic-db/tag-menus.mjs --dry-run --pref=山口県 --match=脱毛
//   node scripts/clinic-db/tag-menus.mjs                            # 未タグのメニューをすべて（migration 0026 が必要）
//   node scripts/clinic-db/tag-menus.mjs --retag --category=hair-removal --match=全身
//                                       # タグ済みで当てはまらなかった（std_item が null の）メニューを付け直す
//
// - 料金があり、名前が代表メニューに関係しそうなものだけ AI に渡す。それ以外は「当てはまらない」として印だけ付ける
// - std_tagged_at が入っているメニューは飛ばすので、途中で止めても続きから再開できる
// - AI は claude-haiku-5-5（CLAUDE_MODEL で変更可）。最後にトークン数を表示する
import fs from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod/v4';
import { loadEnv, supabase, args } from './lib.mjs';

loadEnv();
const opt = args();
const DRY = Boolean(opt['dry-run']);
const LIMIT = opt.limit ? Number(opt.limit) : Infinity;
const BATCH = Number(opt.batch ?? 50);
const CONCURRENCY = 4;
const MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5';
// group（いくつかの代表メニューをまとめた集計用の項目）はタグには使わない
const ITEMS = JSON.parse(fs.readFileSync(new URL('../../src/data/std-items.json', import.meta.url), 'utf8')).filter(
  (i) => !i.group
);
const CODES = ITEMS.map((i) => i.code);

// 代表メニューに関係しそうな名前（これに当たらないメニューは AI に渡さない）
const RELEVANT =
  /脱毛|全身|ワキ|脇|VIO|ハイフ|HIFU|ウルセラ|ウルトラセル|ウルトラフォーマー|ダブロ|ソノクイーン|ULTRA|サーマ|Thermage|ポテンツァ|POTENZA|ダーマペン|Dermapen|ピコ|PICO|トーニング|スポット|シミ取り|IPL|フォト|ルメッカ|Lumecca|ライムライト|ステラ|BBL|ハイドラ|Hydra|ピーリング|ボトックス|ボツリヌス|ボトリヌス|ゼオミン|ニューロノックス|コアトックス|ヒアルロン|ジュビダーム|レスチレン|ボリューマ|ボリフト/i;

const FACE = /顔|フェイス|face/i;

const Tag = z.object({
  results: z.array(
    z.object({
      i: z.number().int().describe('入力の番号'),
      std_item: z.enum(CODES).nullable().describe('当てはまる代表メニューのコード。どれにも当てはまらなければ null'),
      sessions: z
        .number()
        .int()
        .nullable()
        .describe('このメニューの回数（1回なら 1、5回セットなら 5）。分からなければ null'),
      area: z.string().nullable().describe('部位を短く（例: 全身、全身＋顔＋VIO、顔、両ワキ、VIO、全顔、眉間、1cc）'),
      price_per_session: z
        .number()
        .int()
        .nullable()
        .describe('代表メニュー1回ぶんの料金（円）。決め方はシステムの説明どおり。決められなければ null'),
    })
  ),
});

const SYSTEM = `あなたは美容クリニックの料金表を、地域ごとの相場を比べるために整理する担当です。
各メニュー（名前・カテゴリ・料金の表記・最低料金）を、次の「代表メニュー」のどれかに当てはめます。

${ITEMS.map((i) => `- ${i.code}: ${i.label}`).join('\n')}

当てはめ方:
- 施術も部位も同じときだけ当てはめる（下の例外を除く）。部位が違う・狭い（例: 全身の一部だけ、半顔、両頬）・広い（例: 全顔＋首）ものは null。
- 医療脱毛の全身（1回）は、顔とVIOを含むかどうかで分ける。両方含まない → hr-body、両方含む → hr-body-full、どちらか一方だけ含む・書かれていなくて分からない → hr-body-other。腕・脚だけなど全身でないものは null。
- HIFU はウルセラ（Ulthera）だけ ulthera-face。それ以外の HIFU（ウルトラセル、ダブロ、ソノクイーンなど）は hifu-face。
- ピコ以外のレーザートーニング（YAG）は laser-toning-face。ピコトーニングは pico-toning-face。
- 例外（この3つだけ）: レーザートーニング（ピコ以外）と IPL・フォト・光治療は、部位が書かれていなければ全顔とみなす（laser-toning-face / ipl-face）。ダーマペンは「全顔または二の腕」のように全顔と他の部位が同じ料金で選べると書かれているものも全顔とみなす（dermapen-face）。ただしダーマペンで部位が何も書かれていないものは null のまま。部位が書かれていて全顔でないもの（首・デコルテ・背中・両頬など）は従来どおり null。
- ボトックスは額か眉間の「1部位」のときだけ。部位が書かれていないボトックスは null。ヒアルロン酸は 1cc（1本、1シリンジ）のときだけ。
- 「ワキ」「わき」「脇」は、片側と明記されていなければ両ワキ（hr-underarm）とみなす。
- 迷ったら null にする。無理に当てはめない。

1回ぶんの料金（price_per_session）:
- 料金の表記から、代表メニュー1回ぶんの通常料金を円で出す。
- 「5回 198,000円」のように同じ施術を N 回まとめた料金だけが書かれていれば、N で割る（小数は切り捨て）。
- 1回の料金と回数セットの料金が両方あれば、1回の料金を使う。
- 初回・トライアル・モニター・キャンペーンの料金と通常料金が両方あれば、通常料金を使う。初回などの料金しかなければ null。
- 1ショット・1mm・1cm・1単位あたりの料金、月額、サブスク、他の施術とのセットは null。
- 税込・税別はどちらでもよい（書いてあるまま）。

入力のすべての番号について、1件ずつ results に入れて返してください。`;

const db = supabase();
const anthropic = new Anthropic();

// migration 0026 の列があるか
const { error: colErr } = await db.from('prospect_menus').select('std_tagged_at').limit(1);
const HAS_COLUMNS = !colErr;
if (!HAS_COLUMNS && !DRY) {
  console.error('migration 0026（代表メニューの列）が未適用です。--dry-run なら試せます。');
  process.exit(1);
}

// 対象のメニューを読む
let prospectFilter = null;
if (opt.pref) {
  const ids = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('prospects')
      .select('id')
      .eq('prefecture', opt.pref)
      .eq('is_beauty', true)
      .range(from, from + 999);
    if (error) throw error;
    ids.push(...data.map((d) => d.id));
    if (data.length < 1000) break;
  }
  prospectFilter = ids;
}
const menus = [];
for (let from = 0; menus.length < LIMIT * 20 || LIMIT === Infinity; from += 1000) {
  let q = db
    .from('prospect_menus')
    .select('id, prospect_id, name, category_slug, price_text, price_min')
    .is('removed_at', null)
    .order('id')
    .range(from, from + 999);
  if (HAS_COLUMNS && opt.retag) q = q.is('std_item', null).not('std_tagged_at', 'is', null);
  else if (HAS_COLUMNS) q = q.is('std_tagged_at', null);
  if (opt.category) q = q.eq('category_slug', opt.category);
  if (prospectFilter) q = q.in('prospect_id', prospectFilter.slice(0, 300));
  const { data, error } = await q;
  if (error) throw error;
  menus.push(...data);
  if (data.length < 1000) break;
}
const match = opt.match ? new RegExp(opt.match, 'i') : null;
const relevant = (m) => (m.price_min > 0 || m.price_text) && RELEVANT.test(m.name) && (!match || match.test(m.name));
let toAsk = menus.filter(relevant);
const skip = match || opt.retag ? [] : menus.filter((m) => !relevant(m));
if (DRY) {
  // 試すときは偏らないように、ばらけさせて取る
  toAsk = toAsk.filter((_, k) => k % Math.max(1, Math.floor(toAsk.length / LIMIT)) === 0);
}
toAsk = toAsk.slice(0, LIMIT);
console.log(
  `未タグ ${menus.length}件のうち、AI に渡す ${toAsk.length}件・関係なしとして印だけ ${DRY ? 0 : skip.length}件`
);

// 関係ないメニューは印だけ付ける
if (!DRY) {
  const now = new Date().toISOString();
  for (let k = 0; k < skip.length; k += 200) {
    const ids = skip.slice(k, k + 200).map((m) => m.id);
    const { error } = await db.from('prospect_menus').update({ std_tagged_at: now }).in('id', ids);
    if (error) throw error;
  }
}

const usage = { input: 0, output: 0, calls: 0 };
const tally = {};
const samples = [];

async function tagBatch(batch) {
  const lines = batch.map(
    (m, k) =>
      `${k}\t${m.name}\t${m.category_slug ?? '-'}\t${(m.price_text ?? '').replace(/\s+/g, ' ').slice(0, 160)}\t${m.price_min ?? '-'}`
  );
  const response = await anthropic.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    output_config: { format: zodOutputFormat(Tag), effort: 'low' },
    system: SYSTEM,
    messages: [{ role: 'user', content: `番号\t名前\tカテゴリ\t料金の表記\t最低料金\n${lines.join('\n')}` }],
  });
  usage.input += response.usage.input_tokens;
  usage.output += response.usage.output_tokens;
  usage.calls += 1;
  if (response.stop_reason === 'refusal' || !response.parsed_output)
    throw new Error(`結果なし（${response.stop_reason}）`);
  const byI = new Map(response.parsed_output.results.map((r) => [r.i, r]));
  const now = new Date().toISOString();
  const rows = batch.map((m, k) => {
    const r = byI.get(k);
    let item = r?.std_item ?? null;
    // ダーマペンは部位（顔）が書かれているものだけ。AI が部位なしを全顔にしてしまうことがあるので、ここで外す
    if (item === 'dermapen-face' && !FACE.test(`${m.name} ${m.price_text ?? ''}`)) item = null;
    let price = item ? (r.price_per_session ?? null) : null;
    if (price !== null && (price < 500 || price > 3000000)) price = null;
    return {
      id: m.id,
      prospect_id: m.prospect_id,
      name: m.name,
      std_item: item,
      std_sessions: item ? (r.sessions ?? null) : null,
      std_area: item ? (r.area ?? null) : null,
      std_price: price,
      std_tagged_at: r ? now : null,
    };
  });
  for (const r of rows) tally[r.std_item ?? '(なし)'] = (tally[r.std_item ?? '(なし)'] ?? 0) + 1;
  if (DRY) {
    batch.forEach((m, k) => samples.push({ m, r: rows[k] }));
    return;
  }
  // 見られなかった番号（r なし）は std_tagged_at を入れず、次回また見る
  const done = rows.filter((r) => r.std_tagged_at);
  const { error } = await db.from('prospect_menus').upsert(done, { onConflict: 'id' });
  if (error) throw error;
}

const batches = [];
for (let k = 0; k < toAsk.length; k += BATCH) batches.push(toAsk.slice(k, k + BATCH));
let nextBatch = 0;
let finished = 0;
async function worker() {
  while (nextBatch < batches.length) {
    const b = batches[nextBatch++];
    try {
      await tagBatch(b);
    } catch (e) {
      console.error(`\nバッチ失敗: ${e.message ?? e}`);
    }
    finished += b.length;
    process.stdout.write(`\r${finished}/${toAsk.length}`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

if (DRY) {
  const tagged = samples.filter((s) => s.r.std_item);
  const show = Number(opt.show ?? 30);
  console.log(`\n--- 当てはまったもの（${tagged.length}件のうち${Math.min(show, tagged.length)}件）`);
  for (const { m, r } of tagged.slice(0, show))
    console.log(
      `${r.std_item}\t${r.std_sessions ?? '-'}回\t${r.std_area ?? '-'}\t1回 ${r.std_price ?? '-'}\t← ${m.name} ｜ ${(m.price_text ?? '').slice(0, 70)} ｜ ${m.price_min ?? '-'}`
    );
  console.log(`--- 当てはまらなかったもの（例）`);
  for (const { m } of samples.filter((s) => !s.r.std_item).slice(0, 10))
    console.log(`(なし)\t${m.name} ｜ ${(m.price_text ?? '').slice(0, 50)}`);
}
console.log(`\n内訳 ${JSON.stringify(tally)}`);
console.log(
  `AI 呼び出し ${usage.calls}回 / トークン 入力 ${usage.input.toLocaleString()} / 出力 ${usage.output.toLocaleString()}`
);
