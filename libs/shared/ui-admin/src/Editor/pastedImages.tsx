import { Button } from '@darun/ui';
import { isUploadedImageUrl } from '@darun/utils-image-upload';
import type { Fragment, Node, Slice } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { type Editor, useEditorState } from '@tiptap/react';
import { useState } from 'react';

type PastedImages = { externalSources: readonly string[]; omittedCount: number };

function findImages(content: Node | Fragment) {
  const images: { src: string; position: number }[] = [];
  content.descendants((node, position) => {
    if (node.type.name === 'image') images.push({ src: String(node.attrs.src), position });
  });
  return images;
}

function countEmbeddedImages(html: string) {
  return new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img[src^="data:"]').length;
}

function createPastedImageTracker(onChange: (update: (current: PastedImages) => PastedImages) => void) {
  const ownSources = new Set<string>();
  let embeddedCount = 0;

  const rememberOwnImages = ({ state }: EditorView) => {
    for (const { src } of findImages(state.doc)) ownSources.add(src);
    return false;
  };

  return {
    rememberOwnImages,
    // The schema drops embedded images while parsing, so only the HTML still tells how many there were.
    readHtml: (html: string) => {
      embeddedCount = countEmbeddedImages(html);
      return html;
    },
    discard: () => {
      embeddedCount = 0;
    },
    record: (view: EditorView, slice: Slice) => {
      const omittedCount = embeddedCount;
      embeddedCount = 0;
      rememberOwnImages(view);
      const externalSources = findImages(slice.content)
        .map(({ src }) => src)
        .filter(src => !ownSources.has(src) && !isUploadedImageUrl(src));
      if (!omittedCount && !externalSources.length) return;
      onChange(current => ({
        externalSources: [...current.externalSources, ...externalSources],
        omittedCount: current.omittedCount + omittedCount,
      }));
    },
  };
}

export function usePastedImages() {
  const [pastedImages, setPastedImages] = useState<PastedImages>({ externalSources: [], omittedCount: 0 });
  const [tracker] = useState(() => createPastedImageTracker(setPastedImages));
  return {
    pastedImages,
    tracker,
    dismissOmitted: () => setPastedImages(current => ({ ...current, omittedCount: 0 })),
  };
}

export function PastedImageNotice({
  editor,
  images: { externalSources, omittedCount },
  disabled,
  onDismissOmitted,
}: Readonly<{ editor: Editor; images: PastedImages; disabled: boolean; onDismissOmitted: () => void }>) {
  const externalImages = useEditorState({
    editor,
    selector: () =>
      findImages(editor.state.doc)
        .map((image, index) => ({ ...image, order: index + 1 }))
        .filter(({ src }) => externalSources.includes(src)),
  });
  if (!externalImages.length && !omittedCount) return null;

  return (
    <div
      role="status"
      className="space-y-2 rounded-lg border border-warning-border bg-warning-subtle p-3 text-sm text-warning"
    >
      {externalImages.length > 0 && (
        <>
          <p>
            붙여넣은 이미지 {externalImages.length}개는 다른 서비스의 주소를 써서 나중에 보이지 않을 수 있습니다.
            이미지를 선택한 뒤 ‘이미지 추가’로 다시 올려 주세요.
          </p>
          <div className="flex flex-wrap gap-2">
            {externalImages.map(({ position, order }) => (
              <Button
                key={position}
                type="button"
                variant="contained"
                color="secondary"
                disabled={disabled}
                onClick={() => editor.chain().focus().setNodeSelection(position).scrollIntoView().run()}
              >
                {order}번째 이미지 선택
              </Button>
            ))}
          </div>
        </>
      )}
      {omittedCount > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <p>
            안내를 닫기 전까지 붙여넣은 글에서 직접 담긴 이미지 {omittedCount}개가 빠졌습니다. 실행 취소한 붙여넣기도
            함께 셉니다. 필요한 이미지는 파일로 따로 올려 주세요.
          </p>
          <Button type="button" variant="contained" color="secondary" onClick={onDismissOmitted}>
            안내 닫기
          </Button>
        </div>
      )}
    </div>
  );
}
