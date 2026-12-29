import { GapCursor } from '@tiptap/pm/gapcursor';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey, TextSelection, type Selection, type Transaction } from '@tiptap/pm/state';
import { Extension, type Editor } from '@tiptap/react';

type ImageInsertion = { from: number; to: number };
type ImageEdit = { position: number | null; choosing: boolean };

export const imageInsertionKey = new PluginKey<ImageInsertion | null>('imageInsertion');
export const imageEditKey = new PluginKey<ImageEdit | null>('imageEdit');

export function getSelectedImage(selection: Selection) {
  return selection instanceof NodeSelection && selection.node.type.name === 'image' ? selection : null;
}

function followImage(transaction: Transaction, position: number) {
  const moved = transaction.mapping.mapResult(position, 1);
  return moved.deleted ? null : moved.pos;
}

export const ImageDraftTracking = Extension.create({
  name: 'imageDraftTracking',
  addProseMirrorPlugins() {
    return [
      new Plugin<ImageInsertion | null>({
        key: imageInsertionKey,
        state: {
          init: () => null,
          apply(transaction, insertion) {
            const requested = transaction.getMeta(imageInsertionKey) as ImageInsertion | null | undefined;
            if (requested !== undefined) return requested;
            if (!insertion || !transaction.docChanged) return insertion;

            const { from, to } = insertion;
            const start = transaction.mapping.mapResult(from, 1);
            if (from === to) {
              return start.deletedAcross ? null : { from: start.pos, to: start.pos };
            }

            // Keep edge edits outside the original selection and preserve any edits within it.
            const end = transaction.mapping.mapResult(to, -1);
            if (start.deleted || end.deleted || start.pos >= end.pos) return null;
            const selected = transaction.before.slice(from, to);
            return selected.eq(transaction.doc.slice(start.pos, end.pos)) ? { from: start.pos, to: end.pos } : null;
          },
        },
      }),
      new Plugin<ImageEdit | null>({
        key: imageEditKey,
        state: {
          init: () => null,
          apply(transaction, edit) {
            const requested = transaction.getMeta(imageEditKey) as ImageEdit | null | undefined;
            if (requested !== undefined) return requested;
            if (!edit) return edit;
            // Deleting an image can move the selection to its neighbor, which the author did not choose.
            if (transaction.docChanged) {
              return { ...edit, position: edit.position === null ? null : followImage(transaction, edit.position) };
            }
            if (!edit.choosing || !transaction.selectionSet) return edit;
            return { ...edit, position: getSelectedImage(transaction.selection)?.from ?? null };
          },
        },
      }),
    ];
  },
});

function findImage(doc: ProseMirrorNode, image: ProseMirrorNode): number | null {
  let found: number | null = null;
  doc.descendants((node, position) => {
    if (node === image) found = position;
    return found === null;
  });
  return found;
}

// A gap cursor opens a new paragraph on the first keystroke. The bookmark falls back to the text that already follows.
export function moveCaretAfterImage(tr: Transaction, imagePosition: number) {
  const afterImage = tr.doc.resolve(imagePosition + 1);
  tr.setSelection(new GapCursor(afterImage).getBookmark().resolve(tr.doc));
}

export function insertUploadedImage(editor: Editor, insertion: ImageInsertion, src: string, alt: string) {
  const image = editor.schema.nodes.image.create({ src, alt });
  const { selection } = editor.state;
  const caretStayed = selection.from === insertion.from && selection.to === insertion.to;
  const { parent } = selection.$from;
  const replacesEmptyLine = selection.empty && parent.isTextblock && !parent.childCount;
  const inserted = editor
    .chain()
    .insertContentAt(insertion, image, { updateSelection: false })
    .command(({ tr }) => {
      const position = findImage(tr.doc, image);
      // The editor may be unable to fit a block image at this range. Do not apply a partial edit.
      if (position === null) {
        tr.setMeta('preventDispatch', true);
        return false;
      }
      tr.setMeta(imageInsertionKey, null);
      if (!caretStayed) return true;

      const nextLine = editor.schema.nodes.paragraph.create();
      const $image = tr.doc.resolve(position);
      const afterImage = $image.index() + 1;
      if (replacesEmptyLine && $image.parent.canReplaceWith(afterImage, afterImage, nextLine.type)) {
        tr.insert(position + 1, nextLine);
        tr.setSelection(TextSelection.create(tr.doc, position + 2));
      } else {
        moveCaretAfterImage(tr, position);
      }
      return true;
    })
    .run();

  // A plugin can reject the insertion transaction even when the command returns true.
  return inserted && findImage(editor.state.doc, image) !== null;
}
