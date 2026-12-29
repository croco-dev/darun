'use client';

import { EditorContent, useEditor } from '@tiptap/react';
import { type MouseEvent, useEffect, useState } from 'react';
import { createAdminEditorExtensions } from './extensions';
import { imageInsertionKey } from './imageInsertion';
import { MenuBar, type ServiceLinks } from './MenuBar';
import { PastedImageNotice, usePastedImages } from './pastedImages';
import { getEditorTableError, getEditorTablePasteError } from './tableLimits';

type EditorProps = {
  serviceLinks?: ServiceLinks;
  value?: string;
  defaultValue?: string;
  onChange?: (content: string) => void;
  onImageUploadingChange?: (uploading: boolean) => void;
  /** Link, caption or alt text fields are open, so `value` does not contain what the author typed in them yet. */
  onPendingFieldsChange?: (pending: boolean) => void;
  editable?: boolean;
  disabled?: boolean;
  descriptionSections?: boolean;
  prepareHeadingAnchors?: (html: string) => string;
};

function preventCaptionLinkNavigation(event: MouseEvent<HTMLDivElement>) {
  if (event.target instanceof Element && event.target.closest('figure[data-editor-image] figcaption a')) {
    event.preventDefault();
  }
}

export function Editor({
  value,
  defaultValue,
  onChange,
  onImageUploadingChange,
  onPendingFieldsChange,
  editable = true,
  disabled = false,
  descriptionSections = false,
  serviceLinks,
  prepareHeadingAnchors,
}: EditorProps) {
  const initialContent = value !== undefined ? value : (defaultValue ?? '');
  const [rejectedTable, setRejectedTable] = useState<{
    content: string;
    error: string | null;
  }>({
    content: initialContent,
    error: null,
  });
  if (rejectedTable.content !== initialContent) {
    setRejectedTable({ content: initialContent, error: null });
  }
  const reportTableError = (error: string | null) => {
    setRejectedTable(current => (current.error === error ? current : { ...current, error }));
  };
  const rejectedTableError = rejectedTable.error;
  const contentError = getEditorTableError(initialContent);
  const { pastedImages, tracker, dismissOmitted } = usePastedImages();
  const isEditable = editable && !disabled && !contentError;
  const editor = useEditor(
    {
      extensions: createAdminEditorExtensions(reportTableError, descriptionSections, prepareHeadingAnchors),
      content: contentError ? '' : initialContent,
      editable: isEditable,
      editorProps: {
        transformPastedHTML: tracker.readHtml,
        handleDrop: (view, _event, slice) => {
          tracker.record(view, slice);
          return false;
        },
        handlePaste: (view, _event, slice) => {
          const error = getEditorTablePasteError(view.state, slice);
          if (!error) {
            tracker.record(view, slice);
            return false;
          }
          tracker.discard();
          reportTableError(error);
          return true;
        },
        handleDOMEvents: {
          copy: tracker.rememberOwnImages,
          cut: tracker.rememberOwnImages,
          paste: (_view, event) => {
            const error = getEditorTableError(event.clipboardData?.getData('text/html') ?? '');
            if (!error) return false;
            event.preventDefault();
            reportTableError(error);
            return true;
          },
          drop: (_view, event) => {
            const error = getEditorTableError(event.dataTransfer?.getData('text/html') ?? '');
            if (!error) return false;
            event.preventDefault();
            reportTableError(error);
            return true;
          },
        },
      },
      onUpdate: ({ editor: currentEditor }) => {
        if (contentError) return;
        reportTableError(null);
        onChange?.(currentEditor.getHTML());
      },
      immediatelyRender: false,
    },
    [descriptionSections, prepareHeadingAnchors]
  );

  useEffect(() => {
    if (!editor) {
      return;
    }

    if (editor.isEditable !== isEditable) {
      editor.setEditable(isEditable, false);
    }
  }, [editor, isEditable]);

  useEffect(() => {
    if (!editor || contentError) {
      return;
    }

    const nextValue = value !== undefined ? value : (defaultValue ?? '');

    if (editor.getHTML() === nextValue) {
      return;
    }

    const nextContent = prepareHeadingAnchors?.(nextValue) ?? nextValue;
    if (editor.getHTML() === nextContent) return;
    editor.chain().setMeta(imageInsertionKey, null).setContent(nextContent, false).run();
  }, [value, defaultValue, editor, contentError, prepareHeadingAnchors]);

  if (!editor) {
    return (
      <div className="flex flex-col gap-3">
        <div className="h-9 w-64 animate-pulse rounded-lg bg-surface-100" />
        <div className="min-h-72 rounded-card border border-dark-200 bg-surface-100/40 p-4" />
      </div>
    );
  }

  if (contentError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {contentError}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {rejectedTableError && (
        <p role="alert" className="text-sm text-destructive">
          {rejectedTableError}
        </p>
      )}
      <MenuBar
        serviceLinks={serviceLinks}
        editor={editor}
        disabled={!isEditable}
        descriptionSections={descriptionSections}
        onImageUploadingChange={onImageUploadingChange}
        onPendingFieldsChange={onPendingFieldsChange}
      />
      <PastedImageNotice
        editor={editor}
        images={pastedImages}
        disabled={!isEditable}
        onDismissOmitted={dismissOmitted}
      />
      <EditorContent
        editor={editor}
        onClickCapture={preventCaptionLinkNavigation}
        onAuxClickCapture={preventCaptionLinkNavigation}
        className="min-h-72 min-w-0 overflow-x-auto rounded-card border border-dark-200 bg-white p-4 [&_.ProseMirror]:min-h-60 [&_.ProseMirror]:outline-none [&_a]:underline [&_figure]:my-3 [&_figure_img]:h-auto [&_figure_img]:max-w-full [&_figcaption]:mt-2 [&_figcaption]:text-sm [&_figcaption]:[overflow-wrap:anywhere] [&_figcaption_small]:block [&_figcaption_small]:text-dark-600 [&_section[data-description-section=recommend]]:my-2 [&_section[data-description-section=recommend]]:border-l-4 [&_section[data-description-section=recommend]]:border-leaf-200 [&_section[data-description-section=recommend]]:bg-leaf-50/40 [&_section[data-description-section=recommend]]:px-3 [&_section[data-description-section=caution]]:my-2 [&_section[data-description-section=caution]]:border-l-4 [&_section[data-description-section=caution]]:border-yellow-200 [&_section[data-description-section=caution]]:bg-yellow-50/40 [&_section[data-description-section=caution]]:px-3 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-dark-200 [&_th]:bg-surface-100 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_td]:border [&_td]:border-dark-200 [&_td]:px-3 [&_td]:py-2"
      />
    </div>
  );
}
