import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { startStudioProcess, StudioStartError } from '../../electron/studio-process.js';

// デスクトップアプリがサーバーを起動して止める道(electron/studio-process.js と bin/studio.js の IPC)。
// アプリの中の Node の代わりに、ふつうの node で動かす。作る AI は偽接続(STUDIO_AGENT=fake)。実モデルは呼ばない

function cleanEnv(home, extra = {}) {
  const env = { ...process.env, STUDIO_HOME: home, STUDIO_PORT: '0', STUDIO_PREVIEW_PORT: '0', STUDIO_START_SCREEN: '0', ...extra };
  for (const name of ['STUDIO_CLAUDE_BIN', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'STUDIO_RELAY_URL']) delete env[name];
  env.STUDIO_AGENT = extra.STUDIO_AGENT ?? 'fake';
  return env;
}

function portOpen(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

async function tempHome(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-desktop-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  return home;
}

test('サーバーを子として起動し、URL と番号を IPC で受け取り、止める合図で残さず止める', { timeout: 120_000 }, async (t) => {
  const home = await tempHome(t);
  const studio = await startStudioProcess({ env: cleanEnv(home) });
  t.after(() => studio.stop());
  assert.match(studio.url, /^http:\/\/127\.0\.0\.1:\d+\/#token=[0-9a-f]{64}$/);
  assert.equal(studio.home, home);
  assert.equal(new URL(studio.url).port, String(studio.ports.studio));
  assert.ok(studio.ports.preview > 0);
  // npm start と同じサーバー。トークンなしの API は断り、トークンがあれば答える
  const token = new URL(studio.url).hash.slice('#token='.length);
  const origin = new URL(studio.url).origin;
  assert.equal((await fetch(`${origin}/api/projects`)).status, 401);
  assert.equal((await fetch(`${origin}/api/projects`, { headers: { 'X-Studio-Token': token } })).status, 200);
  assert.match(studio.output(), /偽接続/);
  assert.ok(await portOpen(studio.ports.studio, '127.0.0.1'));

  await studio.stop();
  const { code, signal } = await studio.exited;
  assert.equal(signal, null);
  assert.equal(code, 0, studio.output());
  assert.match(studio.output(), /止めました/);
  assert.equal(await portOpen(studio.ports.studio, '127.0.0.1'), false);
  assert.equal(await portOpen(studio.ports.preview, '127.0.0.1'), false);
});

test('アプリが落ちて IPC が切れても、サーバーは残らない', { timeout: 120_000 }, async (t) => {
  const home = await tempHome(t);
  const studio = await startStudioProcess({ env: cleanEnv(home) });
  t.after(() => studio.stop());
  studio.child.disconnect();
  const { code } = await Promise.race([studio.exited, delay(20_000, { code: 'timeout' }, { ref: false })]);
  assert.equal(code, 0, studio.output());
  assert.equal(await portOpen(studio.ports.studio, '127.0.0.1'), false);
});

test('起動できないときは、理由の出力を付けて知らせる', { timeout: 60_000 }, async (t) => {
  const home = await tempHome(t);
  await assert.rejects(startStudioProcess({ env: cleanEnv(home, { STUDIO_AGENT: 'nope' }) }), (error) => {
    assert.ok(error instanceof StudioStartError);
    assert.match(error.output, /STUDIO_AGENT は/);
    return true;
  });
});
