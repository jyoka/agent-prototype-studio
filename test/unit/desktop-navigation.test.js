import assert from 'node:assert/strict';
import test from 'node:test';
import { allowedOrigins, navigationDecision, permissionAllowed } from '../../electron/navigation.js';

// デスクトップアプリの窓が開いてよい場所(electron/navigation.js)。electron は読まない
const origins = allowedOrigins({ studio: 4317, preview: 4318 });

test('Studio と試作品の origin は窓の中で開き、ほかの http と https は既定のブラウザで開く', () => {
  assert.deepEqual(origins, { studio: 'http://127.0.0.1:4317', preview: 'http://localhost:4318' });
  assert.equal(navigationDecision('http://127.0.0.1:4317/#token=abc', origins), 'allow');
  assert.equal(navigationDecision('http://127.0.0.1:4317/api/projects', origins), 'allow');
  assert.equal(navigationDecision('http://localhost:4318/p/sample/build/', origins, { frame: true }), 'allow');
  assert.equal(navigationDecision('https://example.com/docs', origins), 'external');
  assert.equal(navigationDecision('http://example.com/', origins), 'external');
  assert.equal(navigationDecision('mailto:someone@example.com', origins), 'external');
});

test('番号や名前が違うだけの loopback は、Studio と見なさない', () => {
  // Studio は 127.0.0.1、試作品は localhost(studioCsp の frame-src と同じ)だけ
  assert.equal(navigationDecision('http://localhost:4317/', origins), 'external');
  assert.equal(navigationDecision('http://127.0.0.1:4318/p/x/', origins), 'external');
  assert.equal(navigationDecision('http://127.0.0.1:9999/', origins), 'external');
  assert.equal(navigationDecision('https://127.0.0.1:4317/', origins), 'external');
  assert.equal(navigationDecision('http://[::1]:4317/', origins), 'external');
});

test('file、javascript、data などは、どこでも開かない', () => {
  for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,<p>x</p>', 'blob:http://127.0.0.1:4317/abc', 'chrome://settings', 'ms-settings:', 'not a url', '']) {
    assert.equal(navigationDecision(url, origins), 'block', url);
  }
});

test('利用者名を付けて origin を偽る URL は開かない', () => {
  assert.equal(navigationDecision('http://user:pass@127.0.0.1:4317/', origins), 'block');
  assert.equal(navigationDecision('https://127.0.0.1:4317@example.com/', origins), 'block');
});

test('空のページは枠の中でだけ開く', () => {
  assert.equal(navigationDecision('about:blank', origins, { frame: true }), 'allow');
  assert.equal(navigationDecision('about:srcdoc', origins, { frame: true }), 'allow');
  assert.equal(navigationDecision('about:blank', origins), 'block');
});

test('番号が正しくなければ、origin の一覧を作らない', () => {
  assert.throws(() => allowedOrigins({ studio: 0, preview: 4318 }));
  assert.throws(() => allowedOrigins({ studio: 4317, preview: undefined }));
});

test('許可は、Studio の画面のクリップボードへの書き込みだけ', () => {
  assert.equal(permissionAllowed('clipboard-sanitized-write', 'http://127.0.0.1:4317/', origins), true);
  assert.equal(permissionAllowed('clipboard-sanitized-write', 'http://localhost:4318/p/x/', origins), false);
  for (const permission of ['media', 'geolocation', 'notifications', 'clipboard-read', 'openExternal']) {
    assert.equal(permissionAllowed(permission, 'http://127.0.0.1:4317/', origins), false, permission);
  }
  assert.equal(permissionAllowed('clipboard-sanitized-write', '', origins), false);
});
