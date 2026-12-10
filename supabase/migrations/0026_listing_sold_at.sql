-- 売れた（成約した）日時。2026-12-10 に本番へ適用済み。
-- 過去に公開後取り下げられた出品（status='closed'、12件）は取り下げ日時（archived_at）で埋めた。
ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS sold_at timestamptz;
COMMENT ON COLUMN public.listings.sold_at IS '売却（成約）した日時。過去分は取り下げ日時（archived_at）で埋めた';
UPDATE public.listings SET sold_at = archived_at
 WHERE status = 'closed' AND archived_at IS NOT NULL AND sold_at IS NULL;
