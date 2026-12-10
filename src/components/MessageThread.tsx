import { useEffect, useRef, useState } from 'react';
import { createSupabaseBrowserClient } from '~/lib/supabase/client';
import { SENDER_LABELS, type MessageRow } from '~/lib/threads';

type Props = {
  threadId: string;
  initialMessages: MessageRow[];
  viewerOrgId: string;
  buyerOrgId: string;
  sellerOrgId: string;
  isAdmin: boolean;
  threadClosed: boolean;
  participants?: {
    buyer?: { displayName: string; avatarUrl: string | null };
    seller?: { displayName: string; avatarUrl: string | null };
  };
};

// 表示用の日時（サーバー描画とブラウザで同じ結果になるよう日本時間に固定）
const TIME_ZONE = 'Asia/Tokyo';
const dayLabel = (value: string) =>
  new Date(value).toLocaleDateString('ja-JP', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });
const timeLabel = (value: string) =>
  new Date(value).toLocaleTimeString('ja-JP', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' });
const fullLabel = (value: string) => new Date(value).toLocaleString('ja-JP', { timeZone: TIME_ZONE });

export default function MessageThread({
  threadId,
  initialMessages,
  viewerOrgId,
  buyerOrgId,
  sellerOrgId,
  isAdmin,
  threadClosed,
  participants,
}: Props) {
  const [messages, setMessages] = useState<MessageRow[]>(initialMessages);
  const [body, setBody] = useState('');
  const [visibleTo, setVisibleTo] = useState<'all' | 'buyer_side' | 'seller_side'>('all');
  const [status, setStatus] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // 入力欄が下部に固定されているため、最新の発言が入力欄の上に見える位置までだけ動かす
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`thread-${threadId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `thread_id=eq.${threadId}` },
        (payload) => {
          const row = payload.new as MessageRow;
          setMessages((prev) => {
            if (prev.some((m) => m.id === row.id)) return prev;
            return [...prev, row];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [threadId]);

  const canPost =
    !threadClosed &&
    (isAdmin || viewerOrgId === buyerOrgId || viewerOrgId === sellerOrgId);

  // 自分の発言の送り手区分（表示の左右を決めるだけ）
  const mySenderType: MessageRow['sender_type'] | null = isAdmin
    ? 'operator'
    : viewerOrgId === buyerOrgId
      ? 'buyer'
      : viewerOrgId === sellerOrgId
        ? 'seller'
        : null;

  function senderDisplay(
    senderType: MessageRow['sender_type']
  ): { name: string; avatarUrl: string | null; showAvatar: boolean } {
    if (senderType === 'buyer') {
      return {
        name: participants?.buyer?.displayName ?? SENDER_LABELS[senderType] ?? senderType,
        avatarUrl: participants?.buyer?.avatarUrl ?? null,
        showAvatar: true,
      };
    }
    if (senderType === 'seller') {
      return {
        name: participants?.seller?.displayName ?? SENDER_LABELS[senderType] ?? senderType,
        avatarUrl: participants?.seller?.avatarUrl ?? null,
        showAvatar: true,
      };
    }
    return {
      name: SENDER_LABELS[senderType] ?? senderType,
      avatarUrl: null,
      showAvatar: false,
    };
  }

  function initialFrom(name: string): string {
    return (name || '?').trim().slice(0, 1);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() || sending) return;
    setSending(true);
    setStatus('送信中…');

    const res = await fetch(`/api/threads/${threadId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body, visible_to: isAdmin ? visibleTo : 'all' }),
    });
    const json = await res.json();

    if (res.ok) {
      setBody('');
      setStatus('');
    } else {
      setStatus(json.error ?? '送信に失敗しました');
    }
    setSending(false);
  }

  const audienceBadge = (msg: MessageRow) =>
    isAdmin && msg.visible_to !== 'all' ? (
      <span className="rounded-[4px] bg-[var(--amber-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--amber-ink)]">
        {msg.visible_to === 'buyer_side' ? '買い手のみに表示' : '売り手のみに表示'}
      </span>
    ) : null;

  return (
    <div className="flex flex-col">
      {!isAdmin && (
        <p className="mb-5 flex items-start gap-2 rounded-[var(--radius-sm)] bg-[var(--mist)] px-4 py-3 text-[13px] leading-relaxed text-[var(--ink-soft)]">
          <svg
            viewBox="0 0 24 24"
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--mint-ink)]"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6z" />
            <path d="M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0" />
            <path d="M8 11v-4a4 4 0 1 1 8 0v4" />
          </svg>
          <span>
            <span className="nb">運営が仲介しています。</span>
            <span className="nb">合意までは匿名で表示され、</span>
            <span className="nb">連絡先は双方の合意後に開示されます。</span>
          </span>
        </p>
      )}

      <ol className="flex flex-col gap-4" aria-label="メッセージ">
        {messages.length === 0 && (
          <li className="rounded-[var(--radius-md)] border border-dashed border-[var(--line-strong)] bg-[var(--surface)] px-4 py-10 text-center text-sm text-[var(--ink-soft)]">
            {canPost ? 'まだメッセージはありません。下の入力欄から送れます。' : 'まだメッセージはありません。'}
          </li>
        )}
        {messages.map((msg, index) => {
          const sender = senderDisplay(msg.sender_type);
          const day = dayLabel(msg.created_at);
          const showDay = index === 0 || dayLabel(messages[index - 1].created_at) !== day;
          const isMine = mySenderType !== null && msg.sender_type === mySenderType;
          const isNotice = !isMine && msg.sender_type === 'operator';

          const divider = showDay ? (
            <li
              key={`day-${msg.id}`}
              className="flex items-center gap-3 pt-2 text-[12px] font-medium text-[var(--ink-mute)]"
            >
              <span className="h-px flex-1 bg-[var(--line)]" aria-hidden="true" />
              <span>{day}</span>
              <span className="h-px flex-1 bg-[var(--line)]" aria-hidden="true" />
            </li>
          ) : null;

          if (isNotice) {
            return [
              divider,
              <li key={msg.id} className="flex justify-center">
                <div className="w-full max-w-[560px] rounded-[var(--radius-md)] border border-[var(--line)] bg-[var(--porcelain)] px-4 py-3">
                  <p className="flex flex-wrap items-center justify-center gap-x-2 text-[12px] font-bold text-[var(--ink-soft)]">
                    <span>運営からの案内</span>
                    <time className="num font-normal text-[var(--ink-mute)]" dateTime={msg.created_at} title={fullLabel(msg.created_at)}>
                      {timeLabel(msg.created_at)}
                    </time>
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--ink)] [overflow-wrap:anywhere]">
                    {msg.body}
                  </p>
                </div>
              </li>,
            ];
          }

          if (isMine) {
            return [
              divider,
              <li key={msg.id} className="flex justify-end">
                <div className="flex max-w-[min(85%,560px)] flex-col items-end">
                  <span className="sr-only">あなた：</span>
                  <p className="whitespace-pre-wrap rounded-[14px] rounded-br-[4px] bg-[var(--ink)] px-4 py-2.5 text-[15px] leading-relaxed text-white [overflow-wrap:anywhere]">
                    {msg.body}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center justify-end gap-2 text-[11px] text-[var(--ink-mute)]">
                    {audienceBadge(msg)}
                    <time className="num" dateTime={msg.created_at} title={fullLabel(msg.created_at)}>
                      {timeLabel(msg.created_at)}
                    </time>
                  </p>
                </div>
              </li>,
            ];
          }

          return [
            divider,
            <li key={msg.id} className="flex items-start gap-2.5">
              {sender.showAvatar ? (
                sender.avatarUrl ? (
                  <img
                    src={sender.avatarUrl}
                    alt=""
                    className="mt-0.5 h-8 w-8 shrink-0 rounded-full border border-[var(--line)] object-cover"
                  />
                ) : (
                  <span
                    className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--mist)] text-[12px] font-bold text-[var(--ink-soft)]"
                    aria-hidden="true"
                  >
                    {initialFrom(sender.name)}
                  </span>
                )
              ) : (
                <span
                  className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-[11px] font-bold text-white"
                  aria-hidden="true"
                >
                  {initialFrom(sender.name)}
                </span>
              )}
              <div className="flex min-w-0 max-w-[min(85%,560px)] flex-col items-start">
                <p className="mb-1 flex flex-wrap items-center gap-x-2 text-[12px]">
                  <span className="font-bold text-[var(--ink)]">{sender.name}</span>
                  {audienceBadge(msg)}
                </p>
                <p className="whitespace-pre-wrap rounded-[14px] rounded-tl-[4px] border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-[15px] leading-relaxed text-[var(--ink)] [overflow-wrap:anywhere]">
                  {msg.body}
                </p>
                <time
                  className="num mt-1 text-[11px] text-[var(--ink-mute)]"
                  dateTime={msg.created_at}
                  title={fullLabel(msg.created_at)}
                >
                  {timeLabel(msg.created_at)}
                </time>
              </div>
            </li>,
          ];
        })}
      </ol>
      <div
        ref={bottomRef}
        style={{ scrollMarginBottom: 'calc(var(--mt-composer-bottom, 0px) + 168px)' }}
      />

      {canPost ? (
        <form
          onSubmit={handleSubmit}
          className="sticky z-20 mt-6 rounded-[var(--radius-md)] border border-[var(--line)] bg-[var(--surface)] p-3 shadow-[var(--shadow-soft)] sm:p-4"
          style={{ bottom: 'calc(var(--mt-composer-bottom, 0px) + 12px)' }}
        >
          {isAdmin && (
            <fieldset className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--ink)]">
              <legend className="sr-only">表示する相手</legend>
              <label className="inline-flex min-h-[32px] items-center gap-1.5">
                <input type="radio" checked={visibleTo === 'all'} onChange={() => setVisibleTo('all')} />
                双方
              </label>
              <label className="inline-flex min-h-[32px] items-center gap-1.5">
                <input type="radio" checked={visibleTo === 'buyer_side'} onChange={() => setVisibleTo('buyer_side')} />
                買い手のみ
              </label>
              <label className="inline-flex min-h-[32px] items-center gap-1.5">
                <input type="radio" checked={visibleTo === 'seller_side'} onChange={() => setVisibleTo('seller_side')} />
                売り手のみ
              </label>
            </fieldset>
          )}
          <div className="flex items-end gap-2">
            <label htmlFor={`message-body-${threadId}`} className="sr-only">
              メッセージ
            </label>
            <textarea
              id={`message-body-${threadId}`}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={2}
              placeholder="メッセージを入力"
              className="cm-input max-h-48 min-w-0 flex-1 resize-y leading-relaxed"
              required
            />
            <button type="submit" disabled={sending} className="cm-btn-primary shrink-0">
              <span className="sm:hidden">送る</span>
              <span className="hidden sm:inline">メッセージを送る</span>
            </button>
          </div>
          {status && (
            <p className="mt-2 text-sm text-[var(--ink-soft)]" role="status">
              {status}
            </p>
          )}
        </form>
      ) : threadClosed ? (
        <p className="mt-6 rounded-[var(--radius-sm)] bg-[var(--mist)] px-4 py-3 text-sm text-[var(--ink-soft)]">
          このスレッドは終了しています。新しいメッセージは送れません。
        </p>
      ) : null}
    </div>
  );
}
