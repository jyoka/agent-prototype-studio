// Studio の画面の入口(docs/design/react-migration.md)。React で枠を描いてから、前からの画面のコード(/studio.js)を読む。
// studio.js は読み込んだときに id で要素を探すので、枠は先に、同期で描き終える(flushSync)。
// トークンを持つ特権の画面なので、外から来た文字は React の {} で文字として出す。HTML の文字列をそのまま入れる口は使わない
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { StudioFrame } from './frame/StudioFrame.jsx';

const root = createRoot(document.getElementById('studio-root'));
flushSync(() => root.render(<StudioFrame />));

// 前からの画面のコードは束ねない。サーバーの /studio.js をそのまま読む(文字列を組み立てるので、esbuild はこの import を束ねない)
await import(new URL('/studio.js', import.meta.url).href);
