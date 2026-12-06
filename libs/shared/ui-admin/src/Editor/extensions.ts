import Link from '@tiptap/extension-link';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import Typography from '@tiptap/extension-typography';
import { Plugin } from '@tiptap/pm/state';
import { Extension } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { CaptionedImage } from './CaptionedImage';
import { DescriptionDocument, DescriptionSection } from './descriptionSections';
import { HeadingAnchors } from './headingAnchors';
import { ImageInsertionTracking } from './imageInsertion';
import { getEditorDocumentTableError, readTableRowSpan } from './tableLimits';

// Read native DOM spans so HTML bounds apply before ProseMirror allocates its grid.
const tableSpanAttributes = {
  colspan: {
    default: 1,
    parseHTML: (element: HTMLElement) => (element as HTMLTableCellElement).colSpan,
  },
  rowspan: {
    default: 1,
    parseHTML: (element: HTMLElement) => readTableRowSpan(element as HTMLTableCellElement),
  },
};

export function createAdminEditorExtensions(
  onTableRejected?: (message: string) => void,
  descriptionSections = false,
  prepareHeadingAnchors?: (html: string) => string
) {
  return [
    ImageInsertionTracking,
    Extension.create({
      name: 'tableGridLimit',
      addProseMirrorPlugins() {
        return [
          new Plugin({
            filterTransaction(transaction) {
              if (!transaction.docChanged) return true;
              const error = getEditorDocumentTableError(transaction.doc);
              if (!error) return true;
              transaction.setMeta('preventUpdate', true);
              onTableRejected?.(error);
              return false;
            },
          }),
        ];
      },
    }),
    StarterKit.configure({
      heading: { levels: prepareHeadingAnchors ? [1, 2, 3, 4, 5, 6] : [1, 2, 3] },
      document: descriptionSections ? false : undefined,
    }),
    ...(prepareHeadingAnchors ? [HeadingAnchors.configure({ prepareContent: prepareHeadingAnchors })] : []),
    ...(descriptionSections ? [DescriptionDocument, DescriptionSection] : []),
    CaptionedImage,
    Typography,
    Table,
    TableRow,
    TableHeader.extend({
      addAttributes() {
        return { ...this.parent?.(), ...tableSpanAttributes };
      },
    }),
    TableCell.extend({
      addAttributes() {
        return { ...this.parent?.(), ...tableSpanAttributes };
      },
    }),
    Link.configure({
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
    }),
  ];
}
