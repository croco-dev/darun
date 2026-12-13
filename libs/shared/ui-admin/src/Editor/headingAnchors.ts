import { Fragment, type Node, type ResolvedPos, Slice } from '@tiptap/pm/model';
import { Plugin, Selection, type Transaction } from '@tiptap/pm/state';
import { dropPoint, Mapping } from '@tiptap/pm/transform';
import type { EditorView } from '@tiptap/pm/view';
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
        ? node.type.create({ ...node.attrs, sectionId: null, id: null }, content, node.marks)
        : node.copy(content)
    );
  });
  return Fragment.fromArray(nodes);
}

function headingBoundary(position: ResolvedPos, slice: Slice) {
  if (position.parent.type.name !== 'heading' || position.parentOffset !== 0) return null;
  if (slice.content.childCount < 2 && slice.content.firstChild?.type.name !== 'heading') return null;
  return position.before();
}

function withoutTrailingClipboardBoundary(slice: Slice) {
  const last = slice.content.lastChild;
  if (slice.openEnd !== 1 || slice.content.childCount < 2 || !last?.isTextblock || last.content.size) return slice;
  return new Slice(slice.content.cut(0, slice.content.size - last.nodeSize), slice.openStart, 0);
}

function wholeBlocks(selection: Selection) {
  const { $from, $to } = selection;
  if (
    !$from.parent.attrs.sectionId ||
    $from.sameParent($to) ||
    $from.depth !== $to.depth ||
    $from.node(-1) !== $to.node(-1) ||
    $from.parentOffset !== 0
  ) {
    return null;
  }
  const from = $from.before();
  if ($to.parentOffset === 0) return { from, to: $to.before() };
  if ($to.parentOffset === $to.parent.content.size) return { from, to: $to.after() };
  return null;
}

function insertBeforeHeading(
  view: EditorView,
  tr: Transaction,
  position: number,
  slice: Slice,
  event: 'paste' | 'drop'
) {
  const insertion = tr.mapping.maps.length;
  tr.replaceRange(position, position, slice);
  if (tr.mapping.maps.length === insertion) return false;

  const end = tr.mapping.slice(insertion).map(position, 1);
  tr.setSelection(Selection.near(tr.doc.resolve(end), -1));
  if (event === 'paste') tr.setMeta('paste', true);
  view.dispatch(tr.setMeta('uiEvent', event).scrollIntoView());
  if (event === 'drop') view.focus();
  return true;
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
          id: {
            default: null,
            keepOnSplit: false,
            parseHTML: element => element.getAttribute('id'),
            renderHTML: ({ id }) => (id ? { id } : {}),
          },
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
            if (!selection.empty) return false;
            const position = headingBoundary(selection.$from, slice);
            if (position === null) return false;
            return insertBeforeHeading(view, view.state.tr, position, withoutTrailingClipboardBoundary(slice), 'paste');
          },
          handleDrop(view, event, slice, moved) {
            const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
            if (!hit) return false;
            const { doc, selection } = view.state;
            const headingStart = headingBoundary(doc.resolve(hit.pos), slice);
            const tr = view.state.tr;

            if (!moved) {
              if (headingStart === null) return false;
              const copy = view.dragging
                ? new Slice(stripPastedIds(slice.content), slice.openStart, slice.openEnd)
                : slice;
              return insertBeforeHeading(view, tr, headingStart, withoutTrailingClipboardBoundary(copy), 'drop');
            }

            const source = wholeBlocks(selection);
            if (!source) return false;
            const blocks = doc.slice(source.from, source.to);
            const position = headingStart ?? dropPoint(doc, hit.pos, blocks);
            if (position === null) return false;
            if (position >= source.from && position <= source.to) return true;
            tr.delete(source.from, source.to);
            return insertBeforeHeading(view, tr, tr.mapping.map(position), blocks, 'drop');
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
              if (sectionId && node.attrs.id) tr.setNodeAttribute(pos, 'id', null);
              tr.setNodeAttribute(pos, 'sectionId', crypto.randomUUID());
            }
          });

          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});
