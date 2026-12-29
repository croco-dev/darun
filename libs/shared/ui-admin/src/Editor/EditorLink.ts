import Link from '@tiptap/extension-link';
import { Plugin, type Transaction } from '@tiptap/pm/state';
import { AddMarkStep } from '@tiptap/pm/transform';

// Nothing but Hangul can follow the top-level domain of a bare host, so all of it is the sentence around the address.
const koreanAfterHost = /(?<=[a-z0-9])[가-힣]+$/i;

// A path may end in Hangul ("/w/iOS앱"), so only a complete particle is taken off it.
const placeParticle = '(?:에게서|에게|에서|에|으로|로)(?:부터|까지)?';
const particle = [
  `(?:${placeParticle}|와|과|부터|까지|보다|처럼)(?:는|도|만|의)?`,
  '만(?:은|이|을|의)?',
  '은|는|이|가|을|를|의|도',
  '이다|이고|이며|입니다',
].join('|');
const particleAfterPath = new RegExp(`(?<=[a-z0-9/])(?:${particle})$`, 'i');

function readAttachedKorean(address: string) {
  const hasPath = /[/?#]/.test(address.replace(/^[a-z][a-z0-9+.-]*:\/\//i, ''));
  return (hasPath ? particleAfterPath : koreanAfterHost).exec(address)?.[0];
}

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
            const korean = readAttachedKorean(state.doc.textBetween(from, to));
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
