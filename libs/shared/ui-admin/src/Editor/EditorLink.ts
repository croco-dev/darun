import Link from '@tiptap/extension-link';
import { Plugin, type Transaction } from '@tiptap/pm/state';
import { AddMarkStep } from '@tiptap/pm/transform';
import { PasteRule } from '@tiptap/react';

// Nothing but Hangul can follow the top-level domain of a bare host, so all of it is the sentence around the address.
const koreanAfterHost = /(?<=[a-z0-9])[가-힣]+$/i;

// A path may end in Hangul ("/w/iOS앱"), so only a complete particle is taken off it.
const placeParticle = '(?:에게서|에게|에서|에|으로|로)(?:부터|까지)?';
const particle = [
  `(?:${placeParticle}|와|과|부터|까지|보다|처럼)(?:는|도|만|의)?`,
  '은|는|이|가|을|를|의|도',
  '나|이나|랑|이랑|하고|마다|밖에|라도|이라도',
  '이다|이고|이며|입니다',
].join('|');
const onlyParticle = '만(?:은|이|을|의)?';

// After a later slash most particles read as a page name ("/w/에도"), and "만" after a digit is a number ("100만").
const hostSlash = '^[^/?#]+/';
const particleAfterSlash = '(?:에게서|에게|에서|으로)(?:부터|까지)?(?:는|도|만|의)?|에는|입니다';
const particleAfterPath = new RegExp(
  `(?:(?<=[a-z0-9]|${hostSlash})(?:${particle})|(?<=[a-z]|${hostSlash})${onlyParticle}|(?<=/)(?:${particleAfterSlash}))$`,
  'i'
);

function readAttachedKorean(link: string) {
  const address = link.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  return (/[/?#]/.test(address) ? particleAfterPath : koreanAfterHost).exec(address)?.[0];
}

function isAppendedWhileTyping(transaction: Transaction) {
  const source = transaction.getMeta('appendedTransaction') as Transaction | undefined;
  return source !== undefined && !source.getMeta('uiEvent');
}

// A bare name cannot be told apart from a file ("회의록.zip") or a sentence end ("사용합니다.한국").
function isWrittenAsAddress(text: string) {
  return /^(?:https?:\/\/|www\.|mailto:)|^[^\s/?#@]+@[^\s/?#@]+$/i.test(text);
}

function linkOnlyPastedAddress(plugin: Plugin) {
  const { handlePaste } = plugin.props;
  if (!handlePaste) return plugin;
  return new Plugin({
    ...plugin.spec,
    props: {
      ...plugin.props,
      handlePaste(view, event, slice) {
        if (!isWrittenAsAddress(slice.content.textBetween(0, slice.content.size))) return false;
        return handlePaste.call(plugin, view, event, slice);
      },
    },
  });
}

export const EditorLink = Link.extend({
  inclusive: false,
  addPasteRules() {
    return (this.parent?.() ?? []).map(
      ({ find, handler }) =>
        new PasteRule({
          find,
          handler: props => (isWrittenAsAddress(props.match[0]) ? handler(props) : null),
        })
    );
  },
  addProseMirrorPlugins() {
    const { type } = this;
    return [
      ...(this.parent?.() ?? []).map(linkOnlyPastedAddress),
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
  shouldAutoLink: isWrittenAsAddress,
  HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
});
