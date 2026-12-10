-- 0025 見込みクリニックの連絡先: 問い合わせフォームのURL
-- 公開メール（public_email）は 0023 にある。ここではフォームのURLを足すだけ。
-- 運営が案内の手段（郵送・メール・フォーム）を選べるようにするための列。フォームへの自動送信はしない。
-- 何度流しても壊れないように if not exists で書いている。

alter table public.prospects add column if not exists contact_form_url text;  -- 院のサイト（または院がリンクしている外部フォーム）の問い合わせフォーム

