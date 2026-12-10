/** 運営画面「やること」「機器」で使う共通の判定 */

export const STAGES = [
  { key: 'review', label: '確認待ち' },
  { key: 'published', label: '公開中' },
  { key: 'inquiry', label: '問い合わせあり' },
  { key: 'negotiating', label: '条件調整' },
  { key: 'contract', label: '契約' },
  { key: 'done', label: '成約・終了' },
] as const;

export type StageKey = (typeof STAGES)[number]['key'] | 'draft' | 'rejected';

export const STAGE_LABELS: Record<string, string> = {
  ...Object.fromEntries(STAGES.map((s) => [s.key, s.label])),
  draft: '下書き',
  rejected: '差し戻し',
};

export function listingStage(input: {
  status: string;
  approachCount: number;
  hasMediationThread: boolean;
  hasAgreement: boolean;
  dealDone: boolean;
}): StageKey {
  if (input.dealDone || input.status === 'closed') return 'done';
  if (input.status === 'pending_review') return 'review';
  if (input.status === 'draft') return 'draft';
  if (input.status === 'rejected') return 'rejected';
  if (input.hasAgreement) return 'contract';
  if (input.hasMediationThread) return 'negotiating';
  if (input.approachCount > 0) return 'inquiry';
  return 'published';
}

export function waitingLabel(since: string, now = new Date()): string {
  const ms = now.getTime() - new Date(since).getTime();
  if (Number.isNaN(ms)) return '—';
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) return '1時間以内';
  if (hours < 24) return `${hours}時間待ち`;
  return `${Math.floor(hours / 24)}日待ち`;
}

export function machineName(row: { maker?: string | null; model?: string | null } | null | undefined): string {
  return [row?.maker, row?.model].filter(Boolean).join(' ') || '機器名未入力';
}
