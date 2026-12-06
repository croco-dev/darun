import { Fragment, type Node, Slice } from '@tiptap/pm/model';
import { Plugin, Selection, type Transaction } from '@tiptap/pm/state';
import { Mapping } from '@tiptap/pm/transform';
import { Extension } from '@tiptap/react';

const attribute = 'data-section-id';

function stripPastedIds(fragment: Fragment): Fragment {
  const nodes: Node[] = [];
  fragment.forEach(node => {
    if (node.isLeaf) {
      nodes.push(node);
      return;
    }

    const content = stripPastedIds(node.content);
    nodes.push(
      node.type.name === 'heading'
        ? node.type.create({ ...node.attrs, sectionId: null }, content, node.marks)
        : node.copy(content)
    );
  });
  return Fragment.fromArray(nodes);
}

function previousHeadingPositions(oldDoc: Node, transactions: readonly Transaction[]) {
  const mapping = new Mapping();
  for (const transaction of transactions) mapping.appendMapping(transaction.mapping);

  const positions = new Map<string, number>();
  oldDoc.descendants((node, pos) => {
    if (node.type.name !== 'heading' || !node.attrs.sectionId) return;
    const mapped = mapping.mapResult(pos, 1);
    if (!mapped.deleted) positions.set(node.attrs.sectionId, mapped.pos);
  });
  return positions;
}

export const HeadingAnchors = Extension.create<{ prepareContent: (html: string) => string }>({
  name: 'headingAnchors',

  onBeforeCreate() {
    if (typeof this.editor.options.content === 'string') {
      this.editor.options.content = this.options.prepareContent(this.editor.options.content);
    }
  },

  addGlobalAttributes() {
    return [
      {
        types: ['heading'],
        attributes: {
          sectionId: {
            default: null,
            parseHTML: element => element.getAttribute(attribute),
            renderHTML: ({ sectionId }) => (sectionId ? { [attribute]: sectionId } : {}),
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          transformPasted(slice, view) {
            if (view.dragging) return slice;
            return new Slice(stripPastedIds(slice.content), slice.openStart, slice.openEnd);
          },
          handlePaste(view, _event, slice) {
            const { selection } = view.state;
            const { $from } = selection;
            if (!selection.empty || $from.parent.type.name !== 'heading' || $from.parentOffset !== 0) return false;
            if (slice.content.childCount < 2 && slice.content.firstChild?.type.name !== 'heading') return false;

            const index = $from.index(-1);
            if (!$from.node(-1).canReplace(index, index, slice.content)) return false;

            const position = $from.before();
            const tr = view.state.tr.insert(position, slice.content);
            tr.setSelection(Selection.near(tr.doc.resolve(position + slice.content.size), -1));
            view.dispatch(tr.setMeta('paste', true).setMeta('uiEvent', 'paste').scrollIntoView());
            return true;
          },
        },
        appendTransaction(transactions, oldState, state) {
          if (!transactions.some(transaction => transaction.docChanged) || oldState.doc.eq(state.doc)) return null;
          const positions = previousHeadingPositions(oldState.doc, transactions);
          const seen = new Set<string>();
          const tr = state.tr;

          state.doc.descendants((node, pos) => {
            if (node.type.name !== 'heading') return;

            const { sectionId } = node.attrs;
            const previousPosition = positions.get(sectionId);
            const original = previousPosition !== undefined ? state.doc.nodeAt(previousPosition) : null;
            const isCopyBeforeOriginal =
              previousPosition !== undefined &&
              pos < previousPosition &&
              original?.type.name === 'heading' &&
              original.attrs.sectionId === sectionId;
            if (sectionId && !seen.has(sectionId) && !isCopyBeforeOriginal) {
              seen.add(sectionId);
            } else {
              tr.setNodeAttribute(pos, 'sectionId', crypto.randomUUID());
            }
          });

          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});
