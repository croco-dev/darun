import { type NodeRange } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { findWrapping } from '@tiptap/pm/transform';
import { type Editor, Node } from '@tiptap/react';

export const descriptionSectionLabels = {
  recommend: '추천 상황',
  caution: '유의점',
  plain: '일반 본문',
} as const;

export type DescriptionSectionKind = keyof typeof descriptionSectionLabels;

const attribute = 'data-description-section';
const sectionName = 'descriptionSection';

export const DescriptionDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: '(block | descriptionSection)+',
});

export const DescriptionSection = Node.create({
  name: sectionName,
  content: 'block+',
  defining: true,
  isolating: true,

  addAttributes() {
    return {
      kind: {
        default: 'plain',
        parseHTML: element => {
          const kind = element.getAttribute(attribute);
          return kind === 'recommend' || kind === 'caution' ? kind : 'plain';
        },
        renderHTML: ({ kind }) => ({ [attribute]: kind }),
      },
    };
  },

  parseHTML() {
    return [{ tag: `section[${attribute}]` }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['section', HTMLAttributes, 0];
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { selection, tr } = this.editor.state;
        const { $from } = selection;
        if (
          !this.editor.isEditable ||
          !selection.empty ||
          $from.depth !== 2 ||
          $from.parent.type.name !== 'paragraph' ||
          $from.parent.content.size ||
          $from.node(1).type !== this.type ||
          $from.index(1) !== $from.node(1).childCount - 1
        ) {
          return false;
        }
        const range = $from.blockRange($from, parent => parent.type === this.type);
        if (!range) return false;
        this.editor.view.dispatch(tr.lift(range, 0).scrollIntoView());
        return true;
      },
    };
  },
});

function getSectionRange(editor: Editor): NodeRange | null {
  const { doc, selection } = editor.state;
  let { $from, $to } = selection;
  if (selection instanceof TextSelection && !selection.empty) {
    // Positions inside the first or last textblock include the opening or closing tokens of its ancestors.
    if ($from.depth && $from.pos === $from.after(1) - $from.depth) $from = doc.resolve($from.after(1));
    if ($to.depth && $to.pos === $to.before(1) + $to.depth) $to = doc.resolve($to.before(1));
    if ($from.pos >= $to.pos) return null;
  }
  return $from.blockRange($to, parent => parent === doc);
}

export function getDescriptionSectionSelection(editor: Editor) {
  const range = getSectionRange(editor);
  if (!range || !editor.schema.nodes[sectionName]) return { available: false, kind: null };

  const first = range.parent.child(range.startIndex);
  if (first.type.name === sectionName && range.endIndex === range.startIndex + 1) {
    return { available: true, kind: first.attrs.kind as DescriptionSectionKind };
  }
  for (let index = range.startIndex; index < range.endIndex; index++) {
    if (range.parent.child(index).type.name === sectionName) return { available: false, kind: null };
  }
  return { available: true, kind: null };
}

export function setDescriptionSection(editor: Editor, kind: DescriptionSectionKind) {
  if (!editor.isEditable) return;
  const range = getSectionRange(editor);
  const selection = getDescriptionSectionSelection(editor);
  if (!range || !selection.available) return;

  const { tr } = editor.state;
  if (selection.kind) {
    if (selection.kind === kind) return;
    tr.setNodeMarkup(range.start, undefined, { kind });
  } else {
    const wrapping = findWrapping(range, editor.schema.nodes[sectionName], { kind });
    if (!wrapping) return;
    tr.wrap(range, wrapping);
  }
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
}
