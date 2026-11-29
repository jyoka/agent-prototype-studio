// 前からの画面(まだ React にしていない作業台の中身など)を、React の枠の中に置く(docs/design/react-migration.md の 5 節)。
// 中身は index.html の <template> にある。枠を描いたとき(useLayoutEffect)に 1 回だけ移す。
// React はこの要素の子を描かない。だから studio.js が中身を書き換えても、React とぶつからない
import { createElement, useLayoutEffect, useRef } from 'react';

export function LegacyMount({ as = 'div', template, ...props }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const source = document.getElementById(template);
    if (!source || !ref.current || ref.current.childNodes.length > 0) return;
    ref.current.append(source.content);
    source.remove();
  }, [template]);
  return createElement(as, { ...props, ref });
}
