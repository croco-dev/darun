import Link from '@tiptap/extension-link';
import { Plugin, type Transaction } from '@tiptap/pm/state';
import { AddMarkStep } from '@tiptap/pm/transform';

// Hangul right after a letter or digit is Korean grammar, not a path. After a slash only a bare particle is.
const attachedKorean =
  /(?<=[a-z0-9])[가-힣]+$|(?<=\/)(?:은|는|이|가|을|를|의|에|에서|에게|로|으로|와|과|도|만|부터|까지)$/i;

function isAppendedWhileTyping(transaction: Transaction) {
  const source = transaction.getMeta('appendedTransaction') as Transaction | undefined;
  return source !== undefined && !source.getMeta('uiEvent');
}

export const EditorLink = Link.extend({
  inclusive: false,
  addProseMirrorPlugins() {
    const { type } = this;
    return [
      ...(this.parent?.() ?? []),
      // Auto-linking takes everything up to the next space, so narrow the link it has just added.
      new Plugin({
        appendTransaction(transactions, _oldState, state) {
          const tr = state.tr;
          for (const step of transactions.filter(isAppendedWhileTyping).flatMap(({ steps }) => steps)) {
            if (!(step instanceof AddMarkStep) || step.mark.type !== type) continue;
            const { from, to, mark } = step;
            const [korean] = attachedKorean.exec(state.doc.textBetween(from, to)) ?? [];
            const href = String(mark.attrs.href);
            if (!korean || !href.endsWith(korean)) continue;
            tr.removeMark(from, to, type);
            tr.addMark(from, to - korean.length, type.create({ ...mark.attrs, href: href.slice(0, -korean.length) }));
          }
          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
}).configure({
  openOnClick: false,
  autolink: true,
  linkOnPaste: true,
  HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
});
