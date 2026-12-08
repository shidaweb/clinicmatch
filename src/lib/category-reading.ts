// カテゴリページの「読み物」に出す関連記事。記事は Sanity にあるため、slug とタイトルをここで持つ。
// 記事の slug を変えたらここも直すこと。

export interface ReadingLink {
  slug: string;
  title: string;
}

export const CATEGORY_READING: Record<string, ReadingLink[]> = {
  'hair-removal': [
    { slug: 'gentle-max-pro-pricing', title: 'ジェントルマックスプロの中古相場｜年式・状態で変わる価格帯' },
    { slug: 'gentle-max-pro-guide', title: 'ジェントルマックスプロを中古で買う前に｜世代・ショット数・保守の見方' },
    { slug: 'gmp-vs-mediostar', title: 'ジェントルマックスプロ vs メディオスター｜中古で選ぶならどっち？' },
    { slug: 'mediostar-guide', title: 'メディオスターNeXT PRO を中古で買うときの注意点' },
    { slug: 'soprano-guide', title: 'ソプラノチタニウムの中古購入ガイド｜蓄熱式脱毛機の選び方' },
    { slug: 'used-hair-removal-device-checklist', title: '中古脱毛機を購入するときのチェックポイント' },
    { slug: 'sell-hair-removal', title: '使わなくなった脱毛機を売る方法｜買取・仲介・オークションの比較' },
  ],
  'pico-laser': [
    { slug: 'pico-overview', title: 'ピコレーザーの中古相場と購入時の注意点まとめ' },
    { slug: 'pico-comparison', title: 'ピコウェイ vs エンライトン｜中古ピコレーザーの選び方' },
    { slug: 'picosure-guide', title: 'ピコシュアを中古で導入するには｜レーザーモジュール寿命の見極め' },
    { slug: 'pico-used-pitfalls', title: 'ピコ系機器の中古購入でよくある落とし穴（相場・状態・保守）' },
    { slug: 'sell-pico', title: 'ピコレーザーの売却ガイド｜モジュール残寿命で査定額が変わる' },
  ],
  ipl: [
    { slug: 'ipl-overview', title: 'IPL機器の中古購入で見るべきポイント｜ランプ寿命と互換性' },
    { slug: 'lumecca-guide', title: 'ルメッカを中古で買う｜フラッシュランプ残数と相場の関係' },
    { slug: 'm22-guide', title: 'フォトフェイシャルM22の中古導入ガイド' },
    { slug: 'sell-ipl', title: 'IPL機器を売りたいとき｜ランプ交換履歴が査定を左右する' },
  ],
  hifu: [
    { slug: 'hifu-comparison', title: 'HIFU機器の中古選び｜ウルセラ・ダブロ・ウルトラフォーマー比較' },
    { slug: 'ulthera-guide', title: 'ウルセラを中古で買う｜トランスデューサーの残数と真贋確認' },
    { slug: 'sell-hifu', title: 'HIFU機器の売却相場と高価買取のコツ' },
  ],
  rf: [
    { slug: 'rf-comparison', title: 'サーマクール vs ポテンツァ｜中古RF機器の選び方' },
    { slug: 'potenza-guide', title: 'ポテンツァの中古購入ガイド｜チップ在庫とファームウェアの確認' },
    { slug: 'sell-rf', title: 'RF機器の売却ガイド｜ポテンツァ・サーマクールの査定ポイント' },
  ],
  body: [
    { slug: 'body-contouring-overview', title: '痩身機器の中古購入｜アプリケーターとサイクルカードの確認方法' },
    { slug: 'coolsculpting-guide', title: 'クールスカルプティングELITEを中古で導入するには' },
    { slug: 'emsculpt-guide', title: 'エムスカルプトNEOの中古相場と注意点' },
    { slug: 'sell-body-machine', title: '痩身機器の売却｜クルスカ・エムスカの買取価格を上げるには' },
  ],
};
