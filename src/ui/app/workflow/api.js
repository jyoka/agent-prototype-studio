// 業務の流れ図の API(src/server/workflow-map.js)。鍵は前からの画面(studio.js)が sessionStorage に置いたもの
const TOKEN_KEY = 'prototype-studio-token';

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call(path, { method = 'GET', body } = {}) {
  const headers = { 'X-Studio-Token': sessionStorage.getItem(TOKEN_KEY) ?? '' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? 'failed', json?.error?.message ?? `うまくいきませんでした(${res.status})`);
  return json;
}

const base = (id) => `/api/projects/${encodeURIComponent(id)}`;

export const workflowApi = {
  get: (id) => call(`${base(id)}/workflow`).then((r) => r.workflow),
  draft: (id, body = {}) => call(`${base(id)}/workflow/draft`, { method: 'POST', body }).then((r) => r.workflow),
  save: (id, body) => call(`${base(id)}/workflow/save`, { method: 'POST', body }).then((r) => r.workflow),
  future: (id, rev) => call(`${base(id)}/workflow/future`, { method: 'POST', body: { rev } }).then((r) => r.workflow),
  confirm: (id, rev) => call(`${base(id)}/workflow/confirm`, { method: 'POST', body: { rev } }).then((r) => r.workflow),
  cancel: (id) => call(`${base(id)}/workflow/cancel`, { method: 'POST', body: {} }),
  // 整理の板(まとめに、聞き取った要点と確かめたものを出す)
  organize: (id) => call(`${base(id)}/organize`).then((r) => r.organize),
  // 架空のヒアリングを整理の板の要点として足す(src/server/organize.js の addPoint)
  addPoint: (id, text) => call(`${base(id)}/organize/point`, { method: 'POST', body: { text } }),
};
