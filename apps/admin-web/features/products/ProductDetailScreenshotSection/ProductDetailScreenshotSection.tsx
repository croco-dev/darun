'use client';

import { gql, type ApolloCache } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import { VISUAL_UI_ELEMENTS, VISUAL_UI_ELEMENTS_MAX_COUNT } from '@darun/products-domain/visual-ui-elements';
import { queueProductScreenshotRefresh } from '@darun/products-feature';
import {
  AdminScreenshotComparisonReferencesDocument,
  GetProductScreenshotsOnDetailSectionDocument,
  type GetProductScreenshotsOnDetailSectionQuery,
  DeleteProductScreenshotOnDetailSectionDocument,
  UpdateProductScreenshotOnDetailSectionDocument,
  UpdateProductScreenshotWithCaptureOnDetailSectionDocument,
  type UpdateProductScreenshotInput,
  type ScreenshotWithCaptureOnDetailSectionFragment,
  ScreenshotWithCaptureOnDetailSectionFragmentDoc,
  ReorderProductScreenshotsOnDetailSectionDocument,
  useFragment as readFragment,
  type VisualPlatform,
  type VisualScreenType,
  type VisualUiElement,
} from '@darun/provider-graphql';
import { ArrowDown, ArrowUp, Button, ImageOff, Loader2, Pencil, Plus, Trash2 } from '@darun/ui';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminInput,
  AdminLoadingState,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
  AdminSelect,
} from '@darun/ui-admin';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';
import { Link } from '@darun/utils-router';
import { notifications } from '@mantine/notifications';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { SCREENSHOT_CAPTURE_FIELDS, type ScreenshotCaptureField } from '../screenshotCaptureFields';
import { ScreenshotComparisonEditor } from './ScreenshotComparisonEditor';
import { ScreenshotImageReplacementEditor } from './ScreenshotImageReplacementEditor';
import { ScreenshotVisibleTextEditor } from './ScreenshotVisibleTextEditor';

gql`
  query GetProductScreenshotsOnDetailSection($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
      coverScreenshot {
        id
      }
      screenshots {
        id
        imageUrl
        imageAlt
        title
        platform
        screenType
        captureImageUrl
        capturedOn
        appVersion
        screenLocale
        uiElements
      }
    }
  }

  mutation ReorderProductScreenshotsOnDetailSection(
    $productId: ID!
    $orderedIds: [ID!]!
    $expectedOrderIds: [ID!]!
    $expectedCoverId: ID
  ) {
    reorderProductScreenshots(
      productId: $productId
      orderedIds: $orderedIds
      expectedOrderIds: $expectedOrderIds
      expectedCoverId: $expectedCoverId
    )
  }

  mutation DeleteProductScreenshotOnDetailSection($id: String!) {
    deleteProductScreenshot(id: $id) {
      success
    }
  }

  mutation UpdateProductScreenshotOnDetailSection($input: UpdateProductScreenshotInput!) {
    updateProductScreenshot(input: $input) {
      screenshot {
        id
        imageUrl
        imageAlt
        title
        platform
        screenType
      }
    }
  }

  mutation UpdateProductScreenshotWithCaptureOnDetailSection($input: UpdateProductScreenshotInput!) {
    updateProductScreenshot(input: $input) {
      screenshot {
        ...ScreenshotWithCaptureOnDetailSection
      }
    }
  }

  fragment ScreenshotWithCaptureOnDetailSection on Screenshot {
    id
    imageUrl
    imageAlt
    title
    platform
    screenType
    captureImageUrl
    capturedOn
    appVersion
    screenLocale
  }
`;

type ProductDetailScreenshotSectionProps = {
  slug: string;
};

type ScreenshotCardFields = Record<ScreenshotCaptureField, string | null> & {
  id: string;
  imageUrl: string;
  captureImageUrl: string | null;
  imageAlt: string;
  title: string | null;
  platform: VisualPlatform | null;
  screenType: VisualScreenType | null;
  uiElements: VisualUiElement[];
};

type ScreenshotEdit = {
  id: string;
  slug: string;
  snapshot: ScreenshotCardFields | null;
};

function readScreenshotCards(
  data: GetProductScreenshotsOnDetailSectionQuery | null | undefined
): ScreenshotCardFields[] {
  return (data?.tempProductBySlug?.screenshots ?? []).flatMap(screenshot =>
    screenshot
      ? [
          {
            id: screenshot.id ?? '',
            imageUrl: screenshot.imageUrl ?? '',
            captureImageUrl: screenshot.captureImageUrl ?? null,
            imageAlt: screenshot.imageAlt ?? '',
            title: screenshot.title ?? null,
            platform: screenshot.platform ?? null,
            screenType: screenshot.screenType ?? null,
            capturedOn: screenshot.capturedOn ?? null,
            appVersion: screenshot.appVersion ?? null,
            screenLocale: screenshot.screenLocale ?? null,
            uiElements: screenshot.uiElements,
          },
        ]
      : []
  );
}

function hasDifferentCaptureImage(screenshot: ScreenshotCardFields) {
  return screenshot.captureImageUrl !== null && screenshot.captureImageUrl !== screenshot.imageUrl;
}

type ScreenshotMetadataDraft = Record<ScreenshotCaptureField, string> & {
  imageAlt: string;
  title: string;
  platform: VisualPlatform | '';
  screenType: VisualScreenType | '';
};

const pendingMetadataWrites = new WeakMap<ApolloCache, Map<string, Promise<unknown>>>();

function retainSavedCapture(cache: ApolloCache, saved: ScreenshotWithCaptureOnDetailSectionFragment) {
  const id = cache.identify({ __typename: 'Screenshot', id: saved.id });
  if (!id) return;
  const fragment = ScreenshotWithCaptureOnDetailSectionFragmentDoc;
  const current = cache.readFragment({ id, fragment, returnPartialData: true });
  const cachedCaptureImage = current?.captureImageUrl ?? current?.imageUrl;
  if (saved.captureImageUrl !== saved.imageUrl || cachedCaptureImage !== saved.imageUrl) return;
  if (current?.imageUrl === saved.imageUrl) {
    cache.writeFragment({ id, fragment, data: saved });
  } else {
    // A partial flow result can change the displayed URL without changing the capture snapshot.
    cache.modify({
      id,
      fields: {
        capturedOn: () => saved.capturedOn,
        appVersion: () => saved.appVersion,
        screenLocale: () => saved.screenLocale,
      },
    });
  }
}

type ScreenshotOrderDraft = {
  slug: string;
  productId: string;
  savedCoverId: string | null;
  expectedOrderIds: string[];
  rows: ScreenshotCardFields[];
};

const orderControlClass =
  'inline-flex min-h-8 items-center justify-center gap-1 rounded px-2 text-dark-700 hover:bg-surface-200 aria-disabled:opacity-40 focus-visible:outline-offset-2';

const PLATFORM_SELECT_OPTIONS: Array<{
  value: VisualPlatform | '';
  label: string;
}> = [
  { value: '', label: '미분류' },
  { value: 'WEB', label: '웹' },
  { value: 'IOS', label: 'iOS' },
  { value: 'ANDROID', label: 'Android' },
];

const SCREEN_TYPE_SELECT_OPTIONS: Array<{
  value: VisualScreenType | '';
  label: string;
}> = [
  { value: '', label: '미분류' },
  { value: 'HOME', label: '홈' },
  { value: 'ONBOARDING', label: '온보딩' },
  { value: 'SIGN_UP', label: '회원가입' },
  { value: 'SIGN_IN', label: '로그인' },
  { value: 'SEARCH', label: '검색' },
  { value: 'LIST', label: '목록' },
  { value: 'DETAIL', label: '상세' },
  { value: 'CHECKOUT', label: '결제' },
  { value: 'SETTINGS', label: '설정' },
  { value: 'OTHER', label: '기타' },
];

const UI_ELEMENT_LABELS: Record<VisualUiElement, string> = {
  AVATAR: '아바타',
  BADGE: '배지',
  BOTTOM_SHEET: '바텀시트',
  BUTTON: '버튼',
  CALENDAR: '달력',
  CARD: '카드',
  CAROUSEL: '캐러셀',
  DROPDOWN: '드롭다운',
  INPUT: '입력',
  LIST: '리스트',
  MAP: '지도',
  MODAL: '모달',
  NAVIGATION_BAR: '내비게이션 바',
  PAGINATION: '페이지네이션',
  PROGRESS: '프로그레스',
  SEARCH_BAR: '검색 바',
  STEPPER: '스테퍼',
  TAB_BAR: '탭 바',
  TABLE: '테이블',
  TOGGLE: '토글',
};

function selectOptionValue<T extends string>(options: Array<{ value: T; label: string }>, raw: string): T {
  return options.find(option => option.value === raw)?.value ?? options[0].value;
}

function ScreenshotImage({ src, alt }: { src: string; alt: string }) {
  const [hasError, setHasError] = useState(false);
  const [prevSrc, setPrevSrc] = useState(src);

  if (src !== prevSrc) {
    setPrevSrc(src);
    setHasError(false);
  }

  if (hasError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-surface-200 text-dark-400 p-2 text-center">
        <ImageOff size={24} className="shrink-0" aria-hidden="true" />
        <span className="text-2xs text-dark-500">이미지를 불러올 수 없음</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setHasError(true)}
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      loading="lazy"
    />
  );
}

function ScreenshotMetadataEditor({
  screenshot,
  currentUiElements,
  refreshScreenshots,
  onClose,
}: {
  screenshot: ScreenshotCardFields;
  currentUiElements: VisualUiElement[];
  refreshScreenshots: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [initialDraft] = useState<ScreenshotMetadataDraft>(() => {
    const matchesImage = screenshot.captureImageUrl === screenshot.imageUrl;
    return {
      imageAlt: screenshot.imageAlt,
      title: screenshot.title ?? '',
      platform: screenshot.platform ?? '',
      screenType: screenshot.screenType ?? '',
      capturedOn: matchesImage ? (screenshot.capturedOn ?? '') : '',
      appVersion: matchesImage ? (screenshot.appVersion ?? '') : '',
      screenLocale: matchesImage ? (screenshot.screenLocale ?? '') : '',
    };
  });
  const [draft, setDraft] = useState(initialDraft);
  const { cache } = useApolloClient();
  const [isSaving, setIsSaving] = useState(false);
  const [editedUiElements, setEditedUiElements] = useState<VisualUiElement[]>();
  const uiElements = editedUiElements ?? currentUiElements;
  const uiElementCountId = useId();

  const mutationOptions = {
    onError: (error: { message: string }) => {
      notifications.show({
        title: '저장 실패',
        message: error.message,
        color: 'red',
      });
    },
  };
  const [updateScreenshot] = useMutation(UpdateProductScreenshotOnDetailSectionDocument, mutationOptions);
  const [updateScreenshotWithCapture] = useMutation(UpdateProductScreenshotWithCaptureOnDetailSectionDocument, {
    ...mutationOptions,
    fetchPolicy: 'no-cache',
  });

  const saveMetadata = async (input: UpdateProductScreenshotInput, changesCapture: boolean, changesAlt: boolean) => {
    const writes = pendingMetadataWrites.get(cache) ?? new Map<string, Promise<unknown>>();
    pendingMetadataWrites.set(cache, writes);
    const screenshotId = String(input.id);
    const previous = writes.get(screenshotId) ?? Promise.resolve();
    // The save and its gallery refresh finish before another editor saves this screenshot.
    const write = previous
      .catch(() => undefined)
      .then(async () => {
        const fragment = ScreenshotWithCaptureOnDetailSectionFragmentDoc;
        if (!changesCapture) {
          const id = cache.identify({ __typename: 'Screenshot', id: screenshotId });
          const latest = !changesAlt && id ? cache.readFragment({ id, fragment, returnPartialData: true }) : null;
          const imageAlt =
            latest && latest.imageUrl === input.expectedImageUrl ? (latest.imageAlt ?? input.imageAlt) : input.imageAlt;
          const result = await updateScreenshot({ variables: { input: { ...input, imageAlt } } });
          if (result.data?.updateProductScreenshot?.screenshot) await refreshScreenshots();
          return result;
        }
        const { imageAlt, ...captureInput } = input;
        const result = await updateScreenshotWithCapture({
          variables: { input: changesAlt ? { ...captureInput, imageAlt } : captureInput },
          update(store, { data }) {
            const confirmed = readFragment(fragment, data?.updateProductScreenshot?.screenshot);
            if (confirmed) retainSavedCapture(store, confirmed);
          },
        });
        const confirmed = readFragment(fragment, result.data?.updateProductScreenshot?.screenshot);
        // A retained older gallery read may have written after the mutation. Reapply the confirmation after a failed refresh.
        if (confirmed && !(await refreshScreenshots())) retainSavedCapture(cache, confirmed);
        return result;
      });
    writes.set(screenshotId, write);
    try {
      return await write;
    } finally {
      if (writes.get(screenshotId) === write) writes.delete(screenshotId);
    }
  };

  const trimmedAlt = draft.imageAlt.trim();
  const trimmedTitle = draft.title.trim();
  const isSubmitDisabled = isSaving || trimmedAlt.length === 0 || trimmedAlt.length > 100 || trimmedTitle.length > 100;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitDisabled) {
      return;
    }
    setIsSaving(true);
    try {
      const captureChanges: Partial<Record<ScreenshotCaptureField, string | null>> = {};
      for (const { name } of SCREENSHOT_CAPTURE_FIELDS) {
        if (draft[name].trim() !== initialDraft[name]) {
          captureChanges[name] = draft[name].trim() || null;
        }
      }
      const input = {
        id: screenshot.id,
        imageAlt: trimmedAlt,
        expectedImageUrl: screenshot.imageUrl,
        ...(trimmedTitle !== initialDraft.title.trim() ? { title: trimmedTitle || null } : {}),
        ...(draft.platform !== initialDraft.platform ? { platform: draft.platform || null } : {}),
        ...(draft.screenType !== initialDraft.screenType ? { screenType: draft.screenType || null } : {}),
        ...captureChanges,
        ...(editedUiElements !== undefined ? { uiElements: editedUiElements } : {}),
      };
      // On older schemas the capture selection fails validation before input coercion can echo capture values.
      const result = await saveMetadata(
        input,
        Object.keys(captureChanges).length > 0,
        trimmedAlt !== initialDraft.imageAlt.trim()
      );
      if (result.data?.updateProductScreenshot?.screenshot) {
        notifications.show({ message: '메타데이터가 저장되었습니다.', color: 'teal' });
        onClose();
      }
    } catch {
      // Handled by onError; draft stays in local state so input is preserved.
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-2 flex flex-col gap-2 px-1 pb-1">
      <label className="flex flex-col gap-1 text-2xs font-semibold text-dark-600">
        이미지 alt
        <input
          value={draft.imageAlt}
          onChange={event => {
            const value = event.currentTarget.value;
            setDraft(previous => ({
              ...previous,
              imageAlt: value,
            }));
          }}
          disabled={isSaving}
          maxLength={100}
          className="h-9 rounded-lg border border-dark-200 bg-white px-2.5 text-xs font-normal text-dark-900 focus:outline-none focus:ring-2 focus:ring-dark-900/60"
        />
      </label>
      <label className="flex flex-col gap-1 text-2xs font-semibold text-dark-600">
        제목
        <input
          value={draft.title}
          onChange={event => {
            const value = event.currentTarget.value;
            setDraft(previous => ({
              ...previous,
              title: value,
            }));
          }}
          disabled={isSaving}
          maxLength={100}
          placeholder="ex) 회원가입 화면"
          className="h-9 rounded-lg border border-dark-200 bg-white px-2.5 text-xs font-normal text-dark-900 focus:outline-none focus:ring-2 focus:ring-dark-900/60"
        />
      </label>
      <label className="flex flex-col gap-1 text-2xs font-semibold text-dark-600">
        플랫폼
        <AdminSelect
          value={draft.platform}
          onChange={event => {
            const value = event.currentTarget.value;
            setDraft(previous => ({
              ...previous,
              platform: selectOptionValue(PLATFORM_SELECT_OPTIONS, value),
            }));
          }}
          disabled={isSaving}
        >
          {PLATFORM_SELECT_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </AdminSelect>
      </label>
      <label className="flex flex-col gap-1 text-2xs font-semibold text-dark-600">
        화면 유형
        <AdminSelect
          value={draft.screenType}
          onChange={event => {
            const value = event.currentTarget.value;
            setDraft(previous => ({
              ...previous,
              screenType: selectOptionValue(SCREEN_TYPE_SELECT_OPTIONS, value),
            }));
          }}
          disabled={isSaving}
        >
          {SCREEN_TYPE_SELECT_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </AdminSelect>
      </label>
      {SCREENSHOT_CAPTURE_FIELDS.map(({ name, label, input }) => (
        <label key={name} className="flex min-w-0 flex-col gap-1 text-2xs font-semibold text-dark-600">
          {label} (선택)
          <AdminInput
            name={name}
            className="min-w-0 text-xs font-normal"
            disabled={isSaving}
            value={draft[name]}
            onChange={event => {
              const value = event.currentTarget.value;
              setDraft(previous => ({ ...previous, [name]: value }));
            }}
            {...input}
          />
        </label>
      ))}
      <fieldset disabled={isSaving} aria-describedby={uiElementCountId} className="@container min-w-0">
        <legend className="text-2xs font-semibold text-dark-600">UI 요소</legend>
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <output id={uiElementCountId} className="block text-2xs text-dark-600">
            {uiElements.length}개 선택 · 최대 {VISUAL_UI_ELEMENTS_MAX_COUNT}개
          </output>
          <button
            type="button"
            onClick={() => setEditedUiElements([])}
            disabled={uiElements.length === 0}
            className="min-h-8 max-w-full rounded px-1 text-2xs font-medium text-dark-700 underline [overflow-wrap:anywhere] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60"
          >
            전체 해제
          </button>
        </div>
        <div className="grid grid-cols-1 gap-x-2 @min-[14rem]:grid-cols-2">
          {VISUAL_UI_ELEMENTS.map(value => {
            const checked = uiElements.includes(value);
            return (
              <label
                key={value}
                className="flex min-h-8 items-center gap-1.5 text-2xs text-dark-700 has-disabled:opacity-50"
              >
                <input
                  type="checkbox"
                  value={value}
                  checked={checked}
                  disabled={!checked && uiElements.length >= VISUAL_UI_ELEMENTS_MAX_COUNT}
                  onChange={event => {
                    const selected = event.currentTarget.checked;
                    setEditedUiElements(previous => {
                      const current = previous ?? screenshot.uiElements;
                      if (!selected) return current.filter(element => element !== value);
                      return current.length < VISUAL_UI_ELEMENTS_MAX_COUNT ? [...current, value] : previous;
                    });
                  }}
                  className="shrink-0 accent-dark-900 focus-visible:outline-offset-2"
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">{UI_ELEMENT_LABELS[value]}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="flex items-center gap-2">
        <Button
          type="submit"
          size="sm"
          variant="contained"
          color="primary"
          disabled={isSubmitDisabled}
          className="active:scale-[0.98] motion-reduce:transform-none"
        >
          {isSaving ? '저장 중...' : '저장'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="text"
          color="primary"
          onClick={onClose}
          disabled={isSaving}
          className="active:scale-[0.98] motion-reduce:transform-none"
        >
          취소
        </Button>
      </div>
    </form>
  );
}

export const ProductDetailScreenshotSection = ({ slug }: ProductDetailScreenshotSectionProps) => {
  const deletionScope = useRef<AbortController | null>(null);
  const [pendingDeletion, setPendingDeletion] = useState<{ id: string; slug: string } | null>(null);
  const deletingId = pendingDeletion?.slug === slug ? pendingDeletion.id : null;
  const [pendingDelete, setPendingDelete] = useState<{ id: string; slug: string } | null>(null);
  if (pendingDelete && pendingDelete.slug !== slug) setPendingDelete(null);
  const pendingDeleteId = pendingDelete?.id ?? null;
  const [editing, setEditing] = useState<ScreenshotEdit | null>(null);
  const activeEdit = editing?.slug === slug ? editing : null;
  const editingId = activeEdit?.id;
  const [replacement, setReplacement] = useState<{ id: string; productId: string; slug: string } | null>(null);
  const [textEdit, setTextEdit] = useState<{ id: string; productId: string; slug: string } | null>(null);
  const textEditTrigger = useRef<HTMLButtonElement>(null);
  const [orderDraft, setOrderDraft] = useState<ScreenshotOrderDraft | null>(null);
  const [orderFailure, setOrderFailure] = useState<{ draft: ScreenshotOrderDraft; conflict: boolean } | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [unreadGalleryProductId, setUnreadGalleryProductId] = useState<string | null>(null);
  const moveFocus = useRef<HTMLButtonElement | null>(null);
  const restoreReplacementFocus = useRef<{ id: string; slug: string } | null>(null);
  const galleryRef = useRef<HTMLOListElement>(null);
  const addScreenshotId = useId();

  const { client, data, loading, error, observable } = useQuery(GetProductScreenshotsOnDetailSectionDocument, {
    variables: { slug },
  });
  const [reorderScreenshots] = useMutation(ReorderProductScreenshotsOnDetailSectionDocument);

  useLayoutEffect(() => {
    moveFocus.current?.focus();
    moveFocus.current = null;
  }, [orderDraft]);

  const refreshScreenshots = (afterSave = false, savedProductId?: string) =>
    queueProductScreenshotRefresh(
      client,
      slug,
      async () => {
        if (observable.variables.slug === slug) {
          const request = observable.refetch();
          const result = await (afterSave ? request.retain() : request);
          const refreshedProductId = result.data?.tempProductBySlug?.id;
          setUnreadGalleryProductId(current => (current === refreshedProductId ? null : current));
        } else if (afterSave) {
          // A committed edit refreshes its own product after the mounted list switches products.
          await client.query({
            query: GetProductScreenshotsOnDetailSectionDocument,
            variables: { slug },
            fetchPolicy: 'network-only',
          });
        } else {
          return false;
        }
        return true;
      },
      savedProductId
    ).catch(() => false);

  const toggleMetadataEditor = async (screenshot: ScreenshotCardFields) => {
    if (editingId === screenshot.id) {
      setEditing(null);
      return;
    }
    const readSnapshot = () =>
      readScreenshotCards(
        client.readQuery({ query: GetProductScreenshotsOnDetailSectionDocument, variables: { slug } })
      ).find(row => row.id === screenshot.id);
    // A failed refresh can leave the rendered query result behind the normalized cache.
    const cached = readSnapshot();
    const request = { id: screenshot.id, slug, snapshot: cached && !hasDifferentCaptureImage(cached) ? cached : null };
    setEditing(request);
    if (request.snapshot) return;
    const refreshed = await refreshScreenshots();
    const snapshot = refreshed && observable.variables.slug === slug ? readSnapshot() : undefined;
    const next = snapshot && !hasDifferentCaptureImage(snapshot) ? { ...request, snapshot } : null;
    setEditing(current => (current === request ? next : current));
  };
  const [deleteScreenshot] = useMutation(DeleteProductScreenshotOnDetailSectionDocument, {
    onError: err => {
      notifications.show({
        title: '삭제 실패',
        message: err.message,
        color: 'red',
      });
    },
    onCompleted: () => {
      notifications.show({
        message: '스크린샷이 삭제되었습니다.',
        color: 'teal',
      });
      void refreshScreenshots();
    },
  });

  useLayoutEffect(() => {
    const scope = new AbortController();
    deletionScope.current = scope;
    return () => scope.abort();
  }, [slug]);

  const handleDelete = async (id: string) => {
    setPendingDelete(null);
    const signal = deletionScope.current?.signal;
    if (!signal || signal.aborted || deletingId !== null) return;
    const pending = { id, slug };
    setPendingDeletion(pending);
    try {
      let references: string[] = [];
      try {
        const { data } = await client.query({
          query: AdminScreenshotComparisonReferencesDocument,
          variables: { screenshotId: id },
          fetchPolicy: 'no-cache',
          context: { fetchOptions: { signal }, queryDeduplication: false },
        });
        if (!data) throw new Error('Missing comparison references');
        references = data.adminScreenshotComparisonReferences;
      } catch (error) {
        if (signal.aborted) return;
        if (!getMissingGraphQLFields(error, 'Query', new Set(['adminScreenshotComparisonReferences']))) {
          notifications.show({
            title: '삭제 확인 실패',
            message: '비교 묶음 연결을 확인하지 못했습니다. 다시 시도해 주세요.',
            color: 'red',
          });
          return;
        }
      }
      if (signal.aborted) return;
      if (references.length > 0) {
        notifications.show({
          title: '비교 묶음에 연결된 스크린샷입니다.',
          message: `삭제하려면 비교 묶음에서 먼저 해제해 주세요. 연결된 묶음: ${references.join(', ')}`,
          color: 'red',
        });
        return;
      }
      const result = await deleteScreenshot({ variables: { id } });
      if (result.data?.deleteProductScreenshot?.success) {
        setEditing(current => (current?.id === id && current.slug === slug ? null : current));
      }
    } catch {
      // Handled by onError
    } finally {
      setPendingDeletion(current => (current === pending ? null : current));
    }
  };

  const screenshots = readScreenshotCards(data);
  const product = data?.tempProductBySlug;
  const hideUnverifiedGallery = unreadGalleryProductId === product?.id && Boolean(error || loading);
  const draft = orderDraft?.slug === slug && (!product || orderDraft.productId === product.id) ? orderDraft : null;
  const failure = orderFailure && orderFailure.draft === draft ? orderFailure : null;
  const savedCoverId = product?.coverScreenshot?.id ?? null;
  const orderChanged =
    draft !== null &&
    (draft.rows[0]?.id !== draft.savedCoverId ||
      draft.rows.some(({ id }, index) => id !== draft.expectedOrderIds[index]));
  const orderConflict = Boolean(
    draft &&
    (failure?.conflict ||
      (data &&
        !error &&
        (!product ||
          savedCoverId !== draft.savedCoverId ||
          screenshots.length !== draft.expectedOrderIds.length ||
          screenshots.some(({ id }, index) => id !== draft.expectedOrderIds[index]))))
  );
  const currentRows = new Map(screenshots.map(screenshot => [screenshot.id, screenshot]));
  const pendingDeleteAlt = pendingDeleteId ? currentRows.get(pendingDeleteId)?.imageAlt : undefined;
  const activeReplacement = replacement?.slug === slug ? replacement : null;
  const replacingId = activeReplacement?.id ?? null;
  const replacementTargetMissing = Boolean(
    activeReplacement &&
    data &&
    !loading &&
    !error &&
    (product?.id !== activeReplacement.productId || !currentRows.has(activeReplacement.id))
  );
  const displayedScreenshots = draft?.rows.map(row => currentRows.get(row.id) ?? row) ?? screenshots;
  const screenshotCards = displayedScreenshots.map(screenshot => {
    const editor = activeEdit && activeEdit.id === screenshot.id ? activeEdit.snapshot : null;
    return { screenshot, editor, preview: editor ?? screenshot };
  });
  const coverId = orderChanged ? draft.rows[0]?.id : savedCoverId;
  const orderControlsDisabled = savingOrder || loading || Boolean(error) || deletingId !== null || orderConflict;

  useLayoutEffect(() => {
    const target = restoreReplacementFocus.current;
    if (!target || replacingId !== null) return;
    restoreReplacementFocus.current = null;
    if (target.slug !== slug) return;

    const gallery = galleryRef.current;
    const controls =
      gallery && !gallery.hidden
        ? Array.from(gallery.querySelectorAll<HTMLButtonElement>('button[data-replace-image]:enabled'))
        : [];
    const action = controls.find(button => button.dataset.replaceImage === target.id) ?? controls[0];
    (action ?? document.getElementById(addScreenshotId))?.focus();
  });

  const moveScreenshot = (from: number, to: number, button: HTMLButtonElement) => {
    if (!product?.id || orderControlsDisabled || to < 0 || to >= displayedScreenshots.length) return;
    if (from === to && displayedScreenshots[to].id === coverId) return;
    if (document.activeElement === button) moveFocus.current = button;
    const rows = [...displayedScreenshots];
    const [moved] = rows.splice(from, 1);
    rows.splice(to, 0, moved);
    setOrderDraft({
      slug,
      productId: product.id,
      savedCoverId: draft?.savedCoverId ?? savedCoverId,
      expectedOrderIds: draft?.expectedOrderIds ?? screenshots.map(({ id }) => id),
      rows,
    });
  };

  const saveOrder = async () => {
    if (!draft || !orderChanged || orderControlsDisabled) return;
    setSavingOrder(true);
    setOrderFailure(null);
    try {
      const result = await reorderScreenshots({
        variables: {
          productId: draft.productId,
          orderedIds: draft.rows.map(({ id }) => id),
          expectedOrderIds: draft.expectedOrderIds,
          expectedCoverId: draft.savedCoverId,
        },
      });
      if (!result.data?.reorderProductScreenshots) throw new Error('Missing screenshot order confirmation');
      if (!(await refreshScreenshots(true, draft.productId))) setUnreadGalleryProductId(draft.productId);
      setOrderDraft(current => (current === draft ? null : current));
      notifications.show({ message: '스크린샷 순서를 저장했습니다.', color: 'teal' });
    } catch (error) {
      setOrderFailure({
        draft,
        conflict:
          CombinedGraphQLErrors.is(error) &&
          error.errors.some(({ extensions }) => extensions?.code === 'product-screenshot/order-changed'),
      });
    } finally {
      setSavingOrder(false);
    }
  };

  const loadLatestOrder = async () => {
    if (loading || savingOrder || !draft) return;
    if (await refreshScreenshots()) {
      setOrderDraft(current => (current === draft ? null : current));
    }
  };

  const closeReplacement = (id: string) => {
    restoreReplacementFocus.current = { id, slug };
    setReplacement(current => (current?.id === id ? null : current));
  };

  return (
    <AdminPanel>
      <AdminSectionHeader
        title="스크린샷"
        rightSide={
          <Button
            as={Link}
            id={addScreenshotId}
            href={`/products/${encodeURIComponent(slug)}/screenshots/new`}
            variant="contained"
            color="secondary"
            size="sm"
            className="flex items-center gap-1.5 active:scale-[0.98] motion-reduce:transform-none"
          >
            <Plus size={16} className="shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">스크린샷 추가</span>
          </Button>
        }
      />
      <AdminSectionBody>
        {product && <ScreenshotComparisonEditor key={product.id} productId={product.id} />}
        {draft && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {orderConflict && !savingOrder && (
              <p role="alert" className="w-full text-sm text-cherry-700">
                다른 작업으로 스크린샷 목록이나 순서가 바뀌었습니다. 최신 목록을 불러온 뒤 다시 정렬해 주세요.
              </p>
            )}
            {failure && !orderConflict && (
              <p role="alert" className="w-full text-sm text-cherry-700">
                순서를 저장하지 못했습니다. 변경한 순서를 유지했습니다.
              </p>
            )}
            {orderConflict && !savingOrder ? (
              <Button
                variant="contained"
                color="secondary"
                size="sm"
                type="button"
                onClick={() => void loadLatestOrder()}
                disabled={loading || savingOrder}
              >
                최신 목록으로 다시 시작
              </Button>
            ) : (
              <Button
                size="sm"
                type="button"
                onClick={() => void saveOrder()}
                disabled={!orderChanged || orderControlsDisabled}
              >
                {savingOrder ? '순서 저장 중…' : '순서 저장'}
              </Button>
            )}
            <Button size="sm" type="button" variant="text" onClick={() => setOrderDraft(null)} disabled={savingOrder}>
              순서 변경 취소
            </Button>
            <span role="status" className="text-xs text-dark-600">
              {orderChanged && !orderConflict ? '저장하지 않은 순서 변경이 있습니다.' : ''}
            </span>
          </div>
        )}
        {loading && data && (
          <p role="status" className="mb-4 text-xs text-dark-500">
            스크린샷을 새로 불러오는 중입니다.
          </p>
        )}
        {error && (
          <AdminErrorState
            error={error}
            action={
              <Button
                type="button"
                onClick={() => void refreshScreenshots()}
                variant="contained"
                color="secondary"
                className="active:scale-[0.98] motion-reduce:transform-none"
              >
                다시 시도
              </Button>
            }
          />
        )}
        {loading && !data ? (
          <AdminLoadingState />
        ) : (!data || (error && screenshots.length === 0)) && !draft ? null : displayedScreenshots.length === 0 ? (
          <AdminEmptyState
            title="등록된 스크린샷이 없습니다."
            description="서비스의 주요 기능 및 화면을 보여주는 스크린샷을 등록해 보세요."
            action={
              <Button
                as={Link}
                href={`/products/${encodeURIComponent(slug)}/screenshots/new`}
                variant="contained"
                color="secondary"
                size="sm"
                className="flex items-center gap-1.5 active:scale-[0.98] motion-reduce:transform-none"
              >
                <Plus size={16} className="shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">스크린샷 추가</span>
              </Button>
            }
          />
        ) : (
          <ol
            ref={galleryRef}
            hidden={hideUnverifiedGallery}
            className={hideUnverifiedGallery ? 'hidden' : 'grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3'}
            aria-label="스크린샷 순서"
          >
            {screenshotCards.map(({ screenshot, editor, preview }, index) => (
              <li
                key={screenshot.id}
                className="group relative flex flex-col overflow-hidden rounded-lg border border-dark-200 bg-surface-100/30 p-2 transition hover:border-dark-300 hover:shadow-card"
              >
                <a
                  href={preview.imageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="aspect-video w-full overflow-hidden rounded-md bg-dark-100 block cursor-zoom-in group/img relative"
                  title="원본 이미지 보기 (새 창)"
                >
                  <ScreenshotImage
                    key={preview.imageUrl}
                    src={preview.imageUrl}
                    alt={preview.imageAlt || '서비스 스크린샷'}
                  />
                </a>
                <div className="mt-2.5 flex items-center justify-between gap-2 px-1">
                  <span className="truncate text-xs font-medium text-dark-700" title={preview.imageAlt}>
                    {preview.imageAlt || '(대체 텍스트 없음)'}
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void toggleMetadataEditor(screenshot)}
                      disabled={deletingId !== null || replacingId === screenshot.id || !currentRows.has(screenshot.id)}
                      className="inline-flex min-h-10 min-w-10 xl:min-h-8 xl:min-w-8 items-center justify-center rounded p-1 text-dark-400 transition hover:bg-surface-100 hover:text-dark-900 active:scale-95 disabled:opacity-50 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60"
                      title={editingId === screenshot.id ? '메타데이터 편집 닫기' : '메타데이터 수정'}
                      aria-label={editingId === screenshot.id ? '메타데이터 편집 닫기' : '메타데이터 수정'}
                      aria-expanded={editingId === screenshot.id}
                    >
                      <Pencil size={16} className="shrink-0" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete({ id: screenshot.id, slug })}
                      disabled={deletingId !== null || replacingId === screenshot.id || !currentRows.has(screenshot.id)}
                      className="inline-flex min-h-10 min-w-10 xl:min-h-8 xl:min-w-8 items-center justify-center rounded p-1 text-muted-foreground transition hover:bg-destructive-subtle hover:text-destructive active:scale-95 disabled:opacity-50 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/60"
                      title={deletingId === screenshot.id ? '삭제 중...' : '스크린샷 삭제'}
                      aria-label={deletingId === screenshot.id ? '삭제 중' : '스크린샷 삭제'}
                    >
                      {deletingId === screenshot.id ? (
                        <Loader2 size={16} className="animate-spin text-destructive motion-reduce:animate-none" />
                      ) : (
                        <Trash2 size={16} className="shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  </span>
                </div>
                <p className="px-1 text-2xs text-dark-600 [overflow-wrap:anywhere]">
                  {screenshot.uiElements.length
                    ? screenshot.uiElements.map(value => UI_ELEMENT_LABELS[value]).join(', ')
                    : 'UI 요소 미분류'}
                </p>
                {coverId === screenshot.id && (
                  <p className="px-1 text-xs font-medium text-dark-800">
                    {orderChanged ? '대표 화면 예정' : '대표 화면'}
                  </p>
                )}
                {displayedScreenshots.length > 1 && (
                  <div
                    role="group"
                    aria-label={`${index + 1}번 스크린샷 순서 조정`}
                    className="mt-1 flex flex-wrap items-center gap-1 text-xs"
                  >
                    <button
                      type="button"
                      className={orderControlClass}
                      aria-label="위로 이동"
                      aria-disabled={orderControlsDisabled || index === 0}
                      onClick={event => moveScreenshot(index, index - 1, event.currentTarget)}
                    >
                      <ArrowUp size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={orderControlClass}
                      aria-label="아래로 이동"
                      aria-disabled={orderControlsDisabled || index === displayedScreenshots.length - 1}
                      onClick={event => moveScreenshot(index, index + 1, event.currentTarget)}
                    >
                      <ArrowDown size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={orderControlClass}
                      aria-disabled={orderControlsDisabled || (index === 0 && coverId === screenshot.id)}
                      onClick={event => moveScreenshot(index, 0, event.currentTarget)}
                    >
                      첫 화면으로
                    </button>
                  </div>
                )}
                {editor && currentRows.has(screenshot.id) && (
                  <ScreenshotMetadataEditor
                    screenshot={editor}
                    currentUiElements={screenshot.uiElements}
                    refreshScreenshots={() => refreshScreenshots(true)}
                    onClose={() => setEditing(current => (current?.snapshot === editor ? null : current))}
                  />
                )}
                <div className="mt-1 flex flex-wrap gap-1">
                  {product?.id &&
                    currentRows.has(screenshot.id) &&
                    editingId !== screenshot.id &&
                    replacingId !== screenshot.id && (
                      <button
                        type="button"
                        disabled={replacingId !== null || deletingId !== null}
                        data-replace-image={screenshot.id}
                        onClick={() => setReplacement({ id: screenshot.id, productId: product.id, slug })}
                        className="min-h-8 rounded-md px-2 text-xs font-medium text-dark-800 hover:bg-surface-100 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
                      >
                        이미지 교체 및 기록
                      </button>
                    )}
                  {product?.id && currentRows.has(screenshot.id) && (
                    <button
                      type="button"
                      disabled={textEdit?.slug === slug || deletingId !== null}
                      onClick={event => {
                        textEditTrigger.current = event.currentTarget;
                        setTextEdit({ id: screenshot.id, productId: product.id, slug });
                      }}
                      className="min-h-8 rounded-md px-2 text-xs font-medium text-dark-800 hover:bg-surface-100 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
                    >
                      화면 속 문구 편집
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
        {textEdit?.slug === slug && (
          <ScreenshotVisibleTextEditor
            key={`visible-text-${textEdit.id}`}
            id={textEdit.id}
            productId={textEdit.productId}
            onClose={() => {
              setTextEdit(null);
              requestAnimationFrame(() => textEditTrigger.current?.focus());
            }}
          />
        )}
        {activeReplacement && (
          <ScreenshotImageReplacementEditor
            key={activeReplacement.id}
            id={activeReplacement.id}
            productId={activeReplacement.productId}
            slug={activeReplacement.slug}
            targetMissing={replacementTargetMissing}
            onClose={() => closeReplacement(activeReplacement.id)}
            onSaved={async () => {
              if (!(await refreshScreenshots(true, activeReplacement.productId))) {
                setUnreadGalleryProductId(activeReplacement.productId);
              }
              closeReplacement(activeReplacement.id);
              notifications.show({ message: '스크린샷 이미지를 교체했습니다.', color: 'teal' });
            }}
          />
        )}
      </AdminSectionBody>
      <AdminConfirmDialog
        opened={pendingDeleteId !== null}
        title="스크린샷을 삭제할까요?"
        confirmLabel="스크린샷 삭제"
        onConfirm={() => pendingDeleteId && void handleDelete(pendingDeleteId)}
        onCancel={() => setPendingDelete(null)}
      >
        {pendingDeleteAlt && <p className="font-medium text-foreground [overflow-wrap:anywhere]">{pendingDeleteAlt}</p>}
        <p>
          삭제한 스크린샷은 되돌릴 수 없고 공개 화면에서도 사라집니다. 플로에 쓰인 스크린샷은 플로에서 먼저 빼고, 비교
          묶음에 연결된 스크린샷은 묶음에서 먼저 해제해야 삭제할 수 있습니다.
        </p>
      </AdminConfirmDialog>
    </AdminPanel>
  );
};
