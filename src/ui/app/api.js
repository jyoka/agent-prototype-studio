// Studio の API を呼ぶ関数(docs/design/react-migration.md の 6 節)。studio.js から、中身を変えずに移した。
// 鍵(トークン)を付けて呼び、誤りは ApiError にする。一覧は POLL_MS ごとに読む(studio.js の refresh)。
// 読み込んだだけでは何もしない(Node の単体のテストが枠を描くときにも読むため)。鍵は studio.js が起動のときに loadToken で読む
export const TOKEN_KEY = 'prototype-studio-token';
export const POLL_MS = 3000;
// つながらないときの文(studio.js の MESSAGES.offline も、これを使う)
export const OFFLINE_MESSAGE =
  'Studio が止まっています。直し方: npm start を実行したターミナルが開いたままか確かめてください。閉じていたら、もう一度 npm start を実行して、表示された URL を開いてください。';

export class ApiError extends Error {
  constructor(code, message, next = '', places = null) {
    super(message);
    this.code = code;
    // サーバーが返す、次にすること
    this.next = next;
    // 秘密らしい文字列で渡すのを止めたときの場所({ file, line, kind })。値は入らない
    this.places = places;
  }
}

let token = null;

// URL のフラグメントから鍵を読み、履歴に残さないよう消す(ADR-0001 の層 3)。
export function takeTokenFromHash() {
  const match = /^#token=([a-f0-9]{64})$/.exec(location.hash);
  if (!match) return null;
  sessionStorage.setItem(TOKEN_KEY, match[1]);
  history.replaceState(null, '', location.pathname);
  return match[1];
}

function readToken() {
  return takeTokenFromHash() ?? sessionStorage.getItem(TOKEN_KEY);
}

// 起動のときに 1 回呼ぶ。鍵を読み、この後の send と api が付ける
export function loadToken() {
  token = readToken();
  return token;
}

export async function send(path, options = {}) {
  try {
    const { json, ...rest } = options;
    const headers = { ...rest.headers, 'X-Studio-Token': token ?? '' };
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
      rest.body = JSON.stringify(json);
    }
    return await fetch(path, { ...rest, headers });
  } catch {
    throw new ApiError('offline', OFFLINE_MESSAGE);
  }
}

export async function api(path, options = {}) {
  const response = await send(path, options);
  let body = null;
  try {
    body = await response.json();
  } catch {
    // JSON でない応答は下で扱う
  }
  if (!response.ok) {
    throw new ApiError(
      body?.error?.code ?? 'http',
      body?.error?.message ?? `サーバーが ${response.status} を返しました`,
      typeof body?.error?.next === 'string' ? body.error.next : '',
      Array.isArray(body?.error?.places) ? body.error.places : null,
    );
  }
  return body;
}
