'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import { getVisualTextLengthError } from '@darun/products-domain/visual-text';
import { getReusableCreationUploadUrl, type CompletedCreationUpload } from '@darun/products-feature';
import {
  ReplaceProductScreenshotImageOnDetailSectionDocument,
  ScreenshotImageReplacementReviewOnDetailSectionDocument,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { useDiscardConfirmation } from '@darun/ui-admin';
import { useImageUpload } from '@darun/utils-image-upload';
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_SCREENSHOT_BYTES } from '../NewProductScreenshotFormSection/screenshotRedaction';
import {
  LocalScreenshotPreview,
  ScreenshotRedactionEditor,
} from '../NewProductScreenshotFormSection/ScreenshotRedactionEditor';

gql`
  query ScreenshotImageReplacementReviewOnDetailSection($productId: ID!, $id: ID!) {
    screenshotImageReplacementReview(productId: $productId, id: $id) {
      imageRevision
      screenshot {
        id
        imageUrl
        imageAlt
      }
      flowSteps {
        flowId
        title
        position
        caption
      }
      history {
        imageRevision
        previousImageUrl
        imageUrl
        actorId
        replacedAt
      }
    }
  }

  mutation ReplaceProductScreenshotImageOnDetailSection($input: ReplaceProductScreenshotImageInput!) {
    replaceProductScreenshotImage(input: $input) {
      id
      imageUrl
      imageAlt
    }
  }
`;

const timeFormat = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Seoul',
});
const imageClassName = 'h-28 w-full rounded border border-dark-200 bg-surface-100 object-contain';
const inputClassName = 'w-full min-w-0 rounded border border-dark-200 px-2 py-1 text-sm';

export function ScreenshotImageReplacementEditor({
  id,
  productId,
  slug,
  targetMissing,
  onSaved,
  onClose,
}: {
  id: string;
  productId: string;
  slug: string;
  targetMissing: boolean;
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const { data, loading, error, refetch } = useQuery(ScreenshotImageReplacementReviewOnDetailSectionDocument, {
    variables: { productId, id },
    fetchPolicy: 'no-cache',
  });
  const review = data?.screenshotImageReplacementReview;
  const [replaceImage] = useMutation(ReplaceProductScreenshotImageOnDetailSectionDocument, {
    update(cache, { data }) {
      const screenshot = data?.replaceProductScreenshotImage;
      if (!screenshot) return;
      const cacheId = cache.identify({ __typename: 'Screenshot', id: screenshot.id });
      if (!cacheId) return;
      cache.modify({
        id: cacheId,
        fields: {
          captureImageUrl: () => screenshot.imageUrl,
          capturedOn: () => null,
          appVersion: () => null,
          screenLocale: () => null,
        },
      });
    },
  });
  const { upload, configurationError } = useImageUpload();
  const [file, setFile] = useState<File>();
  const [fileSelection, setFileSelection] = useState(0);
  const [redacting, setRedacting] = useState(false);
  const [redactedFile, setRedactedFile] = useState<File>();
  const [imageAlt, setImageAlt] = useState('');
  const [busy, setBusy] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState('');
  const submitting = useRef(false);
  const altErrorId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const completedUpload = useRef<CompletedCreationUpload | null>(null);
  const uploadFile = redacting ? redactedFile : file;
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(!replaced && Boolean(file || imageAlt.trim()));
  const altError = getVisualTextLengthError('screenshotImageAlt', imageAlt);

  useLayoutEffect(() => {
    formRef.current?.focus();
  }, []);

  const loadLatest = async () => {
    try {
      const result = await refetch();
      if (!result.data?.screenshotImageReplacementReview) throw new Error('Missing screenshot');
      setConflict(false);
      setMessage('');
    } catch {
      setMessage('최신 스크린샷을 불러오지 못했습니다. 다시 시도해 주세요.');
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const alt = imageAlt.trim();
    if (submitting.current || !review || !uploadFile || !alt || altError || conflict || loading || targetMissing)
      return;
    submitting.current = true;
    setBusy(true);
    setMessage('');

    const folder = `images/screenshots/${slug}`;
    let imageUrl = getReusableCreationUploadUrl(completedUpload.current, uploadFile, folder);
    try {
      if (!imageUrl) {
        imageUrl = await upload(folder, uploadFile, uploadFile.name);
        if (!imageUrl) {
          setMessage('새 이미지를 업로드하지 못했습니다. 파일을 유지했습니다.');
          return;
        }
        completedUpload.current = { file: uploadFile, folder, url: imageUrl };
      }
      const result = await replaceImage({
        variables: {
          input: { id, productId, imageUrl, imageAlt: alt, expectedImageRevision: review.imageRevision },
        },
      });
      if (!result.data?.replaceProductScreenshotImage) throw new Error('Missing replacement confirmation');
      setReplaced(true);
      await onSaved();
    } catch (failure) {
      if (
        CombinedGraphQLErrors.is(failure) &&
        failure.errors.some(({ extensions }) => extensions?.code === 'product-screenshot/image-changed')
      ) {
        setConflict(true);
        setMessage('이미지가 먼저 바뀌었습니다. 최신 이미지를 불러와 비교해 주세요.');
      } else {
        setMessage(
          imageUrl
            ? '교체를 저장하지 못했습니다. 완료한 업로드와 입력을 유지했습니다.'
            : '새 이미지를 업로드하지 못했습니다. 파일을 유지했습니다.'
        );
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <form
      aria-label="스크린샷 이미지 교체"
      ref={formRef}
      tabIndex={-1}
      onSubmit={submit}
      className="mt-4 grid min-w-0 max-w-3xl gap-3 border-t border-dark-200 pt-4"
    >
      {loading && <p role="status">스크린샷 정보를 불러오는 중입니다.</p>}
      {targetMissing && (
        <p role="alert" className="text-sm text-cherry-700">
          이 스크린샷이 목록에서 사라졌습니다. 창을 닫기 전까지 선택한 파일과 입력을 확인할 수 있습니다.
        </p>
      )}
      {(message || (error && !loading)) && (
        <p role="alert" className="text-sm text-cherry-700">
          {message || '스크린샷 정보를 불러오지 못했습니다.'}
        </p>
      )}
      {review && (
        <>
          <div className="grid min-w-0 grid-cols-2 gap-2 text-xs">
            <figure className="grid min-w-0 content-start gap-1">
              <figcaption>현재 이미지</figcaption>
              <img src={review.screenshot.imageUrl} alt={review.screenshot.imageAlt} className={imageClassName} />
            </figure>
            <figure className="grid min-w-0 content-start gap-1">
              <figcaption>새 이미지</figcaption>
              {uploadFile ? (
                <LocalScreenshotPreview
                  file={uploadFile}
                  alt={imageAlt || '새 이미지 미리보기'}
                  className={imageClassName}
                />
              ) : (
                <p className="grid h-28 place-items-center rounded bg-surface-100 p-1 text-center text-dark-600">
                  파일을 지정해 주세요.
                </p>
              )}
            </figure>
          </div>
          <fieldset className="grid min-w-0 gap-2" disabled={busy}>
            <label className="grid min-w-0 gap-1 text-xs">
              새 이미지 파일
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className={inputClassName}
                onChange={event => {
                  const next = event.currentTarget.files?.[0];
                  const valid =
                    next &&
                    ['image/png', 'image/jpeg', 'image/webp'].includes(next.type) &&
                    next.size <= MAX_SCREENSHOT_BYTES;
                  setFile(valid ? next : undefined);
                  setFileSelection(selection => selection + 1);
                  setRedactedFile(undefined);
                  completedUpload.current = null;
                  if (next && !valid) event.currentTarget.value = '';
                  setMessage(next && !valid ? '10MB 이하의 PNG, JPEG, WebP 파일을 선택해 주세요.' : '');
                }}
              />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={redacting}
                onChange={event => {
                  setRedacting(event.currentTarget.checked);
                  setRedactedFile(undefined);
                  completedUpload.current = null;
                  if (!event.currentTarget.checked) {
                    setFile(undefined);
                    if (fileInput.current) fileInput.current.value = '';
                  }
                }}
              />
              업로드 전에 민감한 부분 가리기
            </label>
            {redacting && file && (
              <ScreenshotRedactionEditor
                key={fileSelection}
                file={file}
                disabled={busy}
                onUploadFileChange={result => {
                  if (completedUpload.current?.file !== result) completedUpload.current = null;
                  setRedactedFile(result);
                }}
              />
            )}
            <label className="grid gap-1 text-xs">
              새 이미지 대체 텍스트
              <input
                className={inputClassName}
                value={imageAlt}
                aria-invalid={altError ? true : undefined}
                aria-describedby={altError ? altErrorId : undefined}
                required
                onChange={event => setImageAlt(event.currentTarget.value)}
              />
            </label>
            {altError && (
              <p id={altErrorId} role="alert" className="text-xs text-destructive">
                {altError}
              </p>
            )}
          </fieldset>
          <p className="text-xs text-dark-600">이미지를 교체하면 이전 캡처의 날짜, 앱 버전, 화면 언어가 지워집니다.</p>
          <div className="grid gap-1 break-words text-xs">
            <p className="font-semibold">연결된 플로</p>
            {review.flowSteps.length > 0 ? (
              <ul className="grid list-disc gap-1 pl-4">
                {review.flowSteps.map(({ flowId, title, position, caption }) => (
                  <li key={flowId}>
                    {title} · {position + 1}단계{caption && ` · ${caption}`}
                  </li>
                ))}
              </ul>
            ) : (
              <p>연결된 플로가 없습니다.</p>
            )}
          </div>
          {review.history.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer">이미지 교체 기록 ({review.history.length})</summary>
              <ul className="grid gap-2 pt-2">
                {review.history.map(record => (
                  <li key={record.imageRevision} className="break-all">
                    <p>
                      버전 {record.imageRevision} · {timeFormat.format(new Date(record.replacedAt))} · {record.actorId}
                    </p>
                    <p>이전 URL {record.previousImageUrl}</p>
                    <p>새 URL {record.imageUrl}</p>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {configurationError && (
            <p role="status" className="text-xs">
              {configurationError}
            </p>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {!targetMissing && (conflict || error) && (
          <Button
            variant="contained"
            color="secondary"
            type="button"
            size="sm"
            disabled={loading || busy}
            onClick={() => void loadLatest()}
          >
            최신 이미지 불러오기
          </Button>
        )}
        {review && (
          <Button
            type="submit"
            size="sm"
            disabled={
              !uploadFile ||
              !imageAlt.trim() ||
              !!altError ||
              !!configurationError ||
              busy ||
              conflict ||
              loading ||
              !!error ||
              targetMissing
            }
          >
            {busy ? '교체 중…' : '이미지 교체'}
          </Button>
        )}
        <Button type="button" size="sm" variant="text" disabled={busy} onClick={() => confirmDiscard(onClose)}>
          취소
        </Button>
      </div>
      {discardGuard}
    </form>
  );
}
