import { SITE } from 'astrowind:config';

/** メール確認後のリダイレクト先オリジン（本番は canonical） */
export function getAuthRedirectOrigin(request: Request): string {
  const { hostname, origin } = new URL(request.url);
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return origin;
  }
  const configured = SITE?.site?.replace(/\/$/, '');
  return configured || origin;
}

/** サイト内の相対パスだけを戻り先として受け付ける */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  if (!v.startsWith('/') || v.startsWith('//') || v.includes('\\')) return null;
  return v;
}

/** 登録→メール確認→ログインのあとに戻る先（同じブラウザ内だけ有効） */
export const NEXT_COOKIE = 'cm_next';

export function getEmailConfirmRedirectUrl(request: Request): string {
  return `${getAuthRedirectOrigin(request)}/auth/confirm`;
}
