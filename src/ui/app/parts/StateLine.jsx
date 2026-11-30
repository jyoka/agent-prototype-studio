// 12 の状態の 1 行(ui-ux-v2.md の 5.4)を React で描く。guide.js の fillState と同じ形(class、data-state、data-mark、3 つの span)。
// kind がなければ、ふつうの 1 文(text)にする。どちらも同じ要素のまま描き替える(studio.js が要素を持っていても、入れ替わらない)
import { stateParts } from '../../guide.js';

export function StateLine({ as: Tag = 'p', kind = null, words = {}, text = '', className = '', ...props }) {
  if (!kind) return <Tag className={className || undefined} {...props}>{text}</Tag>;
  const { mark, parts } = stateParts(kind, words);
  return (
    <Tag className={className ? `${className} state-line` : 'state-line'} data-state={kind} data-mark={mark} {...props}>
      {parts.map(({ part, text: sentence }) => (
        <span key={part} className="state-part" data-part={part}>{sentence}</span>
      ))}
    </Tag>
  );
}
