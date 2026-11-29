// デスクトップアプリの窓が開いてよい場所(ADR 0001 の層 3 はそのまま。窓の側の守りを足す)。
// electron を読まない。単体テスト(test/unit/desktop-navigation.test.js)で確かめる。
//
// - Studio の origin(http://127.0.0.1:<番号>)と、試作品の origin(http://localhost:<番号>。studioCsp の frame-src と同じ)だけを窓の中で開く
// - ほかの http、https、mailto は、利用者の既定のブラウザ(OS のアプリ)で開く
// - それ以外(file:、javascript:、data: など)は、どこでも開かない

const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
// 枠(iframe)が最初に持つ空のページ。中身がないので開いてよい
const EMPTY_FRAME_URLS = new Set(['about:blank', 'about:srcdoc']);

function checkPort(port, name) {
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error(`${name} は 1 から 65535 の整数にしてください(今の値: ${port})`);
}

// 窓の中で開いてよい origin の一覧
export function allowedOrigins({ studio, preview }) {
  checkPort(studio, 'studio の番号');
  checkPort(preview, 'preview の番号');
  return {
    studio: `http://127.0.0.1:${studio}`,
    preview: `http://localhost:${preview}`,
  };
}

function parse(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

// 開く先をどう扱うか。'allow'(窓の中で開く)、'external'(既定のブラウザで開く)、'block'(開かない)。
// frame は、枠(iframe)の中の移動のとき true。枠の中だけ、空のページを開いてよい
export function navigationDecision(url, origins, { frame = false } = {}) {
  if (frame && EMPTY_FRAME_URLS.has(url)) return 'allow';
  const parsed = parse(url);
  if (!parsed) return 'block';
  if (parsed.protocol === 'http:' && (parsed.origin === origins.studio || parsed.origin === origins.preview)) {
    // 利用者名とパスワードを付けた URL は、見た目の origin を偽れるので開かない
    if (parsed.username || parsed.password) return 'block';
    return 'allow';
  }
  if (!EXTERNAL_PROTOCOLS.has(parsed.protocol)) return 'block';
  if (parsed.username || parsed.password) return 'block';
  return 'external';
}

// 画面が求める許可(クリップボードなど)のうち、Studio の画面にだけ許すもの。
// Studio の画面は、場所のコピーと参加の招きのコピー(navigator.clipboard.writeText)だけを使う。
// 試作品(preview の origin)と、ほかの許可(カメラ、マイク、通知、位置など)は、すべて断る
const STUDIO_PERMISSIONS = new Set(['clipboard-sanitized-write']);

export function permissionAllowed(permission, requestingUrl, origins) {
  const parsed = parse(requestingUrl);
  if (!parsed || parsed.origin !== origins.studio) return false;
  return STUDIO_PERMISSIONS.has(permission);
}
