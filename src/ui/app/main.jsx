// Studio の画面の入口(docs/design/react-migration.md)。React で枠を描く。
// 前からの画面のコード(/studio.js)は、index.html でこの script の次に書いた module の script で、この後に動く。
// studio.js は読み込んだときに id で要素を探すので、枠はここで同期で描き終える(flushSync)。
// トークンを持つ特権の画面なので、外から来た文字は React の {} で文字として出す。HTML の文字列をそのまま入れる口は使わない
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { StudioFrame } from './frame/StudioFrame.jsx';

const root = createRoot(document.getElementById('studio-root'));
flushSync(() => root.render(<StudioFrame />));
