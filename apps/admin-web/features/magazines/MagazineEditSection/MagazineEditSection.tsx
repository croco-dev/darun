'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import {
  normalizeMagazineCitations,
  getMagazineLengthErrors,
  getMagazineUsageRecordError,
  isEmptyMagazineBody,
  magazineUsageFields,
  type MagazineUsageRecord,
  getMagazineBackgroundFileError,
  MAGAZINE_BACKGROUND_FILE_ACCEPT,
} from '@darun/magazines-feature';
import { isProductMention } from '@darun/magazines-feature/mentions';
import { MagazineArticle, prepareMagazineEditorContent } from '@darun/magazines-shell';
import { productMentionHref } from '@darun/magazines-shell/mentions';
import {
  MagazineOnAdminEditorDocument,
  EditMagazineOnAdminEditorDocument,
  EditMagazineLinksOnAdminEditorDocument,
  PublishMagazineOnAdminEditorDocument,
  type MagazineOnAdminEditorQuery,
} from '@darun/provider-graphql';
import { Button, Chip, ExternalLink } from '@darun/ui';
import {
  AdminActions,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminPanel,
  AdminSectionBody,
  AdminTextarea,
  Editor,
  getEditorTableError,
  useUnsavedChangesGuard,
} from '@darun/ui-admin';
import { useImageUpload } from '@darun/utils-image-upload';
import { Link, useRouter } from '@darun/utils-router';
import { useRef, useState } from 'react';
import { DraftPreview } from '../../content/DraftPreview';
import { MagazineProductPicker, MagazineProductReferenceList } from './MagazineProductPicker';
import { MagazineReviewPanel } from './MagazineReviewPanel';
import { QuestionReview } from './QuestionReview';
import {
  findCitationProblem,
  findPrerequisiteProblem,
  findUsageProblem,
  usageFields,
  type SaveProblem,
} from './saveProblem';

gql`
  query MagazineOnAdminEditor($slug: String!) {
    tempMagazineBySlug(slug: $slug) {
      id
      revision
      slug
      title
      summary
      content
      usageRecord {
        work
        plan
        environment
        scope
      }
      backgroundImageUrl
      publishedAt
      citations {
        title
        url
      }
      prerequisites {
        articleId
        concept
        slug
      }
      seriesSettings {
        name
        position
      }
      adminProductReferences {
        productId
        name
        isPublished
      }
    }
  }
  mutation EditMagazineOnAdminEditor($slug: String!, $input: EditMagazineInput!) {
    editMagazine(slug: $slug, input: $input) {
      magazine {
        id
        revision
        slug
        title
        summary
        content
        usageRecord {
          work
          plan
          environment
          scope
        }
        backgroundImageUrl
        publishedAt
      }
    }
  }
  mutation EditMagazineLinksOnAdminEditor($slug: String!, $input: EditMagazineInput!) {
    editMagazine(slug: $slug, input: $input) {
      magazine {
        id
        revision
        slug
        title
        summary
        content
        usageRecord {
          work
          plan
          environment
          scope
        }
        backgroundImageUrl
        publishedAt
        prerequisites {
          articleId
          concept
          slug
        }
      }
    }
  }
  mutation PublishMagazineOnAdminEditor($input: PublishMagazineInput!) {
    publishMagazine(input: $input) {
      magazine {
        id
        revision
        slug
        publishedAt
      }
    }
  }
`;

function isRevisionConflict(error: unknown) {
  return (
    CombinedGraphQLErrors.is(error) && error.errors.some(item => item.extensions?.code === 'magazine/revision-conflict')
  );
}

type Magazine = NonNullable<MagazineOnAdminEditorQuery['tempMagazineBySlug']>;

function getEditorValues(
  magazine: Pick<Magazine, 'title' | 'summary' | 'content' | 'usageRecord' | 'backgroundImageUrl'>,
  productReferences: NonNullable<Magazine['adminProductReferences']>,
  seriesSettings: Magazine['seriesSettings'],
  prerequisites: readonly { concept: string; slug: string; articleId?: string }[] | null | undefined,
  citations: Magazine['citations']
) {
  return {
    title: magazine.title,
    summary: magazine.summary ?? '',
    content: magazine.content ?? '',
    usageRecord: {
      work: magazine.usageRecord?.work ?? '',
      plan: magazine.usageRecord?.plan ?? '',
      environment: magazine.usageRecord?.environment ?? '',
      scope: magazine.usageRecord?.scope ?? '',
    },
    backgroundImageUrl: magazine.backgroundImageUrl,
    seriesName: seriesSettings?.name ?? '',
    seriesPosition: seriesSettings?.position?.toString() ?? '',
    citations: citations?.map(({ title, url }) => ({ title, url })) ?? [],
    prerequisites: prerequisites?.map(({ concept, slug, articleId }) => ({ concept, slug, articleId })) ?? [],
    productReferences,
  };
}

const draftRebasedMessage = '편집 기준을 최신 저장본으로 바꿨습니다.';

function MagazineEditor({ magazine }: { magazine: Magazine }) {
  const router = useRouter();
  const [values, setValues] = useState(() =>
    getEditorValues(
      magazine,
      magazine.adminProductReferences ?? [],
      magazine.seriesSettings,
      magazine.prerequisites,
      magazine.citations
    )
  );
  const [citationsAvailable, setCitationsAvailable] = useState(magazine.citations != null);
  const [linksAvailable, setLinksAvailable] = useState(magazine.prerequisites != null);
  const [seriesAvailable, setSeriesAvailable] = useState(magazine.seriesSettings != null);
  const [referencesAvailable, setReferencesAvailable] = useState(magazine.adminProductReferences != null);
  const client = useApolloClient();
  const [revision, setRevision] = useState(magazine.revision);
  const [conflict, setConflict] = useState(false);
  const [latest, setLatest] = useState<Magazine | null>(null);
  const [saved, setSaved] = useState(values);
  const [reviewEpoch, advanceReviewEpoch] = useState(0);
  const [changeReason, setChangeReason] = useState('');
  const [publishedAt, setPublishedAt] = useState(magazine.publishedAt);
  const [busy, setBusy] = useState<'save' | 'publish' | 'reload' | null>(null);
  const [publishConfirmOpened, setPublishConfirmOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const fieldErrors = getMagazineLengthErrors({ title: values.title.trim(), summary: values.summary });
  if (!values.title.trim()) fieldErrors.title = '글 제목을 입력해주세요.';
  const [lastMessage, setMessage] = useState<string | null>(null);
  const pending = useRef(false);
  const imageUploadPending = useRef(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [hasPendingFields, setHasPendingFields] = useState(false);
  const backgroundUploadPending = useRef(false);
  const [backgroundUploading, setBackgroundUploading] = useState(false);
  const [backgroundError, setBackgroundError] = useState<string | null>(null);
  const backgroundInput = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const { upload, configurationError } = useImageUpload();
  const textDirty =
    values.title !== saved.title || values.summary !== saved.summary || values.content !== saved.content;
  const backgroundDirty = values.backgroundImageUrl !== saved.backgroundImageUrl;
  const productsDirty =
    values.productReferences.length !== saved.productReferences.length ||
    values.productReferences.some(
      (reference, index) => reference.productId !== saved.productReferences[index]?.productId
    );
  const seriesDirty = values.seriesName !== saved.seriesName || values.seriesPosition !== saved.seriesPosition;
  const seriesName = values.seriesName.trim();
  const seriesPosition = values.seriesPosition.trim();
  const seriesPositionNumber = Number(seriesPosition);
  const seriesEnabled = !!(seriesName || seriesPosition);
  const seriesNameError =
    seriesEnabled && (!seriesName || seriesName.length > 120) ? '연재 이름을 120자 이내로 입력해주세요.' : null;
  const seriesPositionError =
    seriesEnabled && (!/^\d+$/.test(seriesPosition) || seriesPositionNumber < 1 || seriesPositionNumber > 2147483647)
      ? '1 이상의 회차 순서를 숫자로 입력해주세요.'
      : null;
  const linksDirty = JSON.stringify(values.prerequisites) !== JSON.stringify(saved.prerequisites);
  const citationsDirty = JSON.stringify(values.citations) !== JSON.stringify(saved.citations);
  const usageDirty = usageFields.some(key => values.usageRecord[key] !== saved.usageRecord[key]);
  const usageRecord = usageFields.some(key => values.usageRecord[key] !== '') ? values.usageRecord : null;
  const publicChangeReason = changeReason.trim();
  const dirty =
    citationsDirty ||
    linksDirty ||
    textDirty ||
    backgroundDirty ||
    productsDirty ||
    seriesDirty ||
    usageDirty ||
    publicChangeReason !== '';
  const message = dirty && lastMessage !== draftRebasedMessage ? null : lastMessage;
  const leaveGuard = useUnsavedChangesGuard(dirty);
  const uploading = imageUploading || backgroundUploading;
  const isPending = () => pending.current || imageUploadPending.current || backgroundUploadPending.current;
  const coverControlsDisabled = !!busy || backgroundUploading || conflict;
  const [editLinks] = useMutation(EditMagazineLinksOnAdminEditorDocument);
  const [edit] = useMutation(EditMagazineOnAdminEditorDocument);
  const [publish] = useMutation(PublishMagazineOnAdminEditorDocument);

  const updateUsage = (key: keyof MagazineUsageRecord, value: string) => {
    advanceReviewEpoch(epoch => epoch + 1);
    setValues(current => ({ ...current, usageRecord: { ...current.usageRecord, [key]: value } }));
  };

  const uploadBackground = async (file: File) => {
    if (pending.current || backgroundUploadPending.current || conflict) return;
    setMessage(null);
    setBackgroundError(null);
    const fileError = getMagazineBackgroundFileError(file) ?? configurationError;
    if (fileError) {
      setBackgroundError(fileError);
      return;
    }
    backgroundUploadPending.current = true;
    setBackgroundUploading(true);
    try {
      const backgroundImageUrl = await upload('images/magazines', file, file.name);
      if (!backgroundImageUrl) throw new Error('Missing uploaded background');
      setValues(current => ({ ...current, backgroundImageUrl }));
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setBackgroundError('배경 이미지를 업로드하지 못했습니다. 파일을 다시 선택해주세요.');
    } finally {
      backgroundUploadPending.current = false;
      setBackgroundUploading(false);
    }
  };

  const removeBackground = () => {
    if (pending.current || backgroundUploadPending.current || conflict) return;
    setValues(current => ({ ...current, backgroundImageUrl: '' }));
    setBackgroundError(null);
    setMessage(null);
    backgroundInput.current?.focus();
  };

  // Checked from the top of the screen down, so the first problem is the first field to fix.
  const findSaveProblem = (): SaveProblem | null => {
    const tableError = textDirty ? getEditorTableError(values.content) : null;
    if (textDirty && fieldErrors.title) return { field: 'title', message: fieldErrors.title };
    if (textDirty && fieldErrors.summary) return { field: 'summary', message: fieldErrors.summary };
    if (tableError) return { field: 'content', message: tableError };
    const listProblem =
      (usageDirty && usageRecord && findUsageProblem(usageRecord)) ||
      findCitationProblem(values.citations) ||
      (linksDirty && findPrerequisiteProblem(values.prerequisites, magazine.slug));
    if (listProblem) return listProblem;
    if (seriesDirty && seriesNameError) return { field: 'seriesName', message: seriesNameError };
    if (seriesDirty && seriesPositionError) return { field: 'seriesPosition', message: seriesPositionError };
    return null;
  };

  const moveToField = (field: string) => {
    const target = form.current?.querySelector<HTMLElement>(`[data-field="${field}"]`);
    target?.focus({ preventScroll: true });
    // The sticky action bar can cover a field that already counts as visible.
    target?.scrollIntoView({ block: field === 'content' ? 'start' : 'center' });
  };

  const save = async () => {
    if (isPending() || hasPendingFields || !dirty || conflict) return;
    const { title, summary, content, backgroundImageUrl } = values;
    setMessage(null);
    setShowFieldErrors(textDirty || seriesDirty);
    const problem = findSaveProblem();
    if (problem) {
      setError(problem.message);
      moveToField(problem.field);
      return;
    }
    const citations = normalizeMagazineCitations(values.citations);
    if (!citations) return;
    const prerequisites = values.prerequisites.map(({ concept, slug, articleId }) => ({
      concept: concept.trim(),
      slug: slug.trim(),
      articleId,
    }));
    const series = seriesEnabled ? { name: seriesName, position: seriesPositionNumber } : null;
    pending.current = true;
    setBusy('save');
    setError(null);
    try {
      const persist = linksDirty ? editLinks : edit;
      const { data } = await persist({
        variables: {
          slug: magazine.slug,
          input: {
            ...(textDirty && { title: title.trim(), summary, content }),
            ...(backgroundDirty && { backgroundImageUrl }),
            ...(productsDirty && { productIds: values.productReferences.map(reference => reference.productId) }),
            ...(publicChangeReason && { changeReason: publicChangeReason }),
            ...(citationsDirty && { citations }),
            ...(linksDirty && { prerequisites }),
            ...(seriesDirty && { series }),
            ...(usageDirty && { usageRecord }),
            expectedRevision: revision,
          },
        },
        update(cache) {
          cache.evict({ id: 'ROOT_QUERY', fieldName: 'tempAllMagazines' });
        },
      });
      const result:
        | (Pick<
            Magazine,
            | 'id'
            | 'title'
            | 'summary'
            | 'content'
            | 'usageRecord'
            | 'backgroundImageUrl'
            | 'publishedAt'
            | 'revision'
            | 'slug'
          > & { prerequisites?: Magazine['prerequisites'] })
        | undefined = data?.editMagazine.magazine;
      if (!result) throw new Error('Missing saved magazine');
      const next = getEditorValues(
        result,
        values.productReferences,
        series,
        'prerequisites' in result ? result.prerequisites : prerequisites,
        citations
      );
      advanceReviewEpoch(epoch => epoch + 1);
      setRevision(result.revision);
      setPublishedAt(result.publishedAt);
      setValues(next);
      if (next.title !== saved.title) router.refresh();
      setSaved(next);
      setChangeReason('');
      setMessage('매거진을 저장했습니다.');
    } catch (cause) {
      if (isRevisionConflict(cause)) {
        setConflict(true);
        setLatest(null);
        setError('다른 곳에서 글이 변경되었습니다. 입력한 내용은 유지됩니다. 최신 저장본을 확인해주세요.');
      } else if (
        productsDirty &&
        CombinedGraphQLErrors.is(cause) &&
        cause.errors.some(item => item.extensions?.code === 'magazine/product-reference-unavailable')
      ) {
        setError('서비스 목록을 저장하지 못했습니다. 선택한 서비스가 모두 등록되어 있는지 확인해주세요.');
      } else if (
        linksDirty &&
        CombinedGraphQLErrors.is(cause) &&
        cause.errors.some(item => item.extensions?.code === 'magazine/invalid-args')
      ) {
        setError(
          '저장하지 못했습니다. 보충 글의 공개 상태와 주소를 확인하세요. 주소가 바뀌었다면 글을 다시 불러와 주세요.'
        );
      } else setError('저장하지 못했습니다. 입력한 내용은 유지됩니다. 다시 시도해주세요.');
    } finally {
      pending.current = false;
      setBusy(null);
    }
  };

  const bodyMissing = !publishedAt && isEmptyMagazineBody(values.content);
  const missingItems = [!values.summary.trim() && '한 줄 요약', !values.backgroundImageUrl && '배경 이미지'].filter(
    item => item !== false
  );

  const publishMagazine = async () => {
    if (isPending() || hasPendingFields || dirty || publishedAt || conflict || bodyMissing) return;
    pending.current = true;
    setBusy('publish');
    setError(null);
    setMessage(null);
    try {
      const { data } = await publish({
        variables: {
          input: { slug: magazine.slug, expectedRevision: revision },
        },
        update(cache) {
          cache.evict({ id: 'ROOT_QUERY', fieldName: 'tempAllMagazines' });
        },
      });
      const result = data?.publishMagazine.magazine;
      if (!result?.publishedAt) throw new Error('Missing publication');
      setRevision(result.revision);
      setPublishedAt(result.publishedAt);
      setMessage('매거진을 발행했습니다.');
    } catch (cause) {
      if (isRevisionConflict(cause)) {
        setConflict(true);
        setLatest(null);
        setError('검토한 뒤 글이 변경되어 발행하지 않았습니다. 최신 저장본을 확인해주세요.');
      } else setError('발행하지 못했습니다. 저장된 초안은 유지됩니다. 다시 시도해주세요.');
    } finally {
      pending.current = false;
      setBusy(null);
    }
  };

  const readLatest = async () => {
    if (isPending()) return;
    pending.current = true;
    setBusy('reload');
    setLatest(null);
    setError(null);
    try {
      const { data } = await client.query({
        query: MagazineOnAdminEditorDocument,
        variables: { slug: magazine.slug },
        fetchPolicy: 'no-cache',
      });
      if (!data?.tempMagazineBySlug || data.tempMagazineBySlug.id !== magazine.id) {
        throw new Error('Missing current magazine');
      }
      setLatest(data.tempMagazineBySlug);
    } catch {
      setError('최신 저장본을 불러오지 못했습니다. 입력한 내용은 유지됩니다. 다시 확인해주세요.');
    } finally {
      pending.current = false;
      setBusy(null);
    }
  };

  const acceptLatest = (keepDraft: boolean) => {
    if (!latest || isPending()) return;
    if (keepDraft && productsDirty && latest.adminProductReferences == null) {
      setError('최신 소개 서비스 목록을 확인하지 못했습니다. 최신 저장본을 다시 확인해주세요.');
      return;
    }
    if (keepDraft && citationsDirty && latest.citations == null) {
      setError('최신 참고문헌을 읽지 못했습니다. 최신 저장본을 다시 확인해주세요.');
      return;
    }
    if (keepDraft && linksDirty && latest.prerequisites == null) {
      setError('최신 배경지식 목록을 불러오지 못했습니다. 최신 저장본을 다시 확인해주세요.');
      return;
    }
    if (keepDraft && seriesDirty && latest.seriesSettings == null) {
      setError('최신 연재 설정을 읽지 못했습니다. 최신 저장본을 다시 확인해주세요.');
      return;
    }
    const next = getEditorValues(
      latest,
      latest.adminProductReferences ?? saved.productReferences,
      latest.seriesSettings,
      latest.prerequisites,
      latest.citations
    );
    setCitationsAvailable(latest.citations != null);
    setLinksAvailable(latest.prerequisites != null);
    setSeriesAvailable(latest.seriesSettings != null);
    advanceReviewEpoch(epoch => epoch + 1);
    setRevision(latest.revision);
    setReferencesAvailable(latest.adminProductReferences != null);
    setSaved(next);
    setPublishedAt(latest.publishedAt);
    if (!keepDraft) {
      setChangeReason('');
      setValues(next);
      setBackgroundError(null);
    } else {
      setValues(current => ({
        ...(textDirty ? current : next),
        backgroundImageUrl: backgroundDirty ? current.backgroundImageUrl : next.backgroundImageUrl,
        usageRecord: usageDirty ? current.usageRecord : next.usageRecord,
        citations: citationsDirty ? current.citations : next.citations,
        prerequisites: linksDirty ? current.prerequisites : next.prerequisites,
        seriesName: seriesDirty ? current.seriesName : next.seriesName,
        seriesPosition: seriesDirty ? current.seriesPosition : next.seriesPosition,
        productReferences: productsDirty ? current.productReferences : next.productReferences,
      }));
    }
    setLatest(null);
    setConflict(false);
    setError(null);
    setMessage(keepDraft ? draftRebasedMessage : '최신 저장본을 편집기에 반영했습니다.');
  };

  return (
    <form
      ref={form}
      onSubmit={event => {
        event.preventDefault();
        void save();
      }}
      className="flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Chip color={publishedAt ? 'success' : 'filledGray'}>{publishedAt ? '발행됨' : '초안(미발행)'}</Chip>
        {publishedAt && (
          <Button
            as="a"
            href={`https://darun.io/ko/magazines/${encodeURIComponent(magazine.slug)}`}
            target="_blank"
            rel="noreferrer noopener"
            variant="text"
            color="secondary"
            size="sm"
            className="inline-flex items-center gap-1.5"
          >
            <span>공개 글 보기</span>
            <ExternalLink size={14} aria-hidden="true" />
          </Button>
        )}
      </div>
      <AdminField label="글 제목" error={showFieldErrors && fieldErrors.title}>
        <AdminInput
          data-field="title"
          value={values.title}
          disabled={!!busy}
          onChange={event => {
            const title = event.currentTarget.value;
            setValues(current => ({ ...current, title }));
          }}
        />
      </AdminField>
      <AdminField label="한 줄 요약" error={showFieldErrors && fieldErrors.summary}>
        <AdminInput
          data-field="summary"
          value={values.summary}
          disabled={!!busy}
          onChange={event => {
            const summary = event.currentTarget.value;
            setValues(current => ({ ...current, summary }));
          }}
        />
      </AdminField>
      <section aria-label="배경 이미지" className="flex min-w-0 flex-col items-start gap-2">
        {values.backgroundImageUrl ? (
          <img
            src={values.backgroundImageUrl}
            alt="매거진 배경 이미지"
            referrerPolicy="no-referrer"
            className="max-h-48 max-w-full rounded-lg border border-border object-contain"
          />
        ) : (
          <p className="text-sm text-muted-foreground">배경 이미지 없음</p>
        )}
        <AdminField label="배경 이미지 파일" error={backgroundError} className="w-full min-w-0 max-w-sm">
          <AdminInput
            ref={backgroundInput}
            type="file"
            className="py-1.5 file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-secondary-foreground hover:file:bg-dark-150"
            accept={MAGAZINE_BACKGROUND_FILE_ACCEPT}
            disabled={coverControlsDisabled}
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void uploadBackground(file);
            }}
          />
        </AdminField>
        {values.backgroundImageUrl && (
          <Button
            variant="text"
            color="danger"
            size="sm"
            type="button"
            disabled={coverControlsDisabled}
            onClick={removeBackground}
          >
            배경 이미지 제거
          </Button>
        )}
        <output
          aria-label="배경 이미지 업로드"
          aria-atomic="true"
          className="text-sm text-muted-foreground empty:sr-only"
        >
          {backgroundUploading ? '배경 이미지를 업로드하고 있습니다. 완료 후 저장할 수 있습니다.' : ''}
        </output>
      </section>
      <section aria-label="본문" data-field="content" tabIndex={-1} className="min-w-0 focus:outline-none">
        <h2 className="mb-2 text-sm font-medium text-foreground">본문</h2>
        <Editor
          value={values.content}
          serviceLinks={currentHref => {
            const options = referencesAvailable
              ? values.productReferences.map(({ productId, name }, index) => ({
                  href: productMentionHref(magazine.id, productId),
                  label: `${index + 1}. ${name ?? '삭제된 서비스'} (${productId})`,
                }))
              : undefined;
            if (currentHref && isProductMention(currentHref) && !options?.some(option => option.href === currentHref)) {
              return [{ href: currentHref, label: '기존 연결 유지 (서비스 확인 불가)' }, ...(options ?? [])];
            }
            return options;
          }}
          prepareHeadingAnchors={prepareMagazineEditorContent}
          disabled={!!busy}
          editable={!busy}
          onChange={content => {
            advanceReviewEpoch(epoch => epoch + 1);
            setValues(current => ({ ...current, content }));
          }}
          onImageUploadingChange={uploading => {
            imageUploadPending.current = uploading;
            setImageUploading(uploading);
          }}
          onPendingFieldsChange={setHasPendingFields}
        />
      </section>
      <fieldset disabled={!!busy || conflict} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <legend className="text-sm font-medium">실사용 리뷰 기록</legend>
        <p className="text-sm text-muted-foreground sm:col-span-2">
          발행하면 입력한 내용이 그대로 공개됩니다. 일반 기사는 네 항목을 모두 비워 두세요.
        </p>
        {usageFields.map(key => {
          const { label, maxLength } = magazineUsageFields[key];
          return (
            <AdminField key={key} label={label}>
              {key === 'scope' ? (
                <AdminTextarea
                  data-field={`usageRecord.${key}`}
                  rows={3}
                  value={values.usageRecord.scope}
                  maxLength={maxLength}
                  onChange={event => updateUsage(key, event.currentTarget.value)}
                />
              ) : (
                <AdminInput
                  data-field={`usageRecord.${key}`}
                  value={values.usageRecord[key]}
                  maxLength={maxLength}
                  onChange={event => updateUsage(key, event.currentTarget.value)}
                />
              )}
            </AdminField>
          );
        })}
      </fieldset>
      <MagazineReviewPanel
        magazineId={magazine.id}
        revision={revision}
        epoch={reviewEpoch}
        draftMatchesSaved={values.content === saved.content && !usageDirty}
        content={values.content}
        disabled={!!busy || uploading || conflict}
        onApply={content => setValues(current => ({ ...current, content }))}
      />
      {publishedAt && (
        <AdminField
          label="공개할 변경 이유"
          optional
          help="추천이 달라졌다면 이유를 한 줄로 적어 주세요. 저장하면 글과 ‘내용이 달라진 글’ 목록에 공개됩니다. 비워 두면 기존 안내가 유지됩니다."
        >
          <AdminInput
            value={changeReason}
            maxLength={200}
            disabled={!!busy || conflict}
            onChange={event => setChangeReason(event.currentTarget.value)}
          />
        </AdminField>
      )}
      {citationsAvailable && (
        <fieldset disabled={!!busy || conflict} className="grid min-w-0 gap-3">
          <legend className="text-sm font-medium">참고문헌</legend>
          <p className="text-sm text-muted-foreground">
            같은 원문 주소를 등록한 발행 글끼리 연결됩니다. 문서를 구분하는 주소 뒷부분도 포함하세요.
          </p>
          {values.citations.map((item, index) => (
            <div key={index} className="grid min-w-0 gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              {(['title', 'url'] as const).map(field => (
                <AdminField key={field} label={field === 'title' ? '자료 제목' : '원문 주소'}>
                  <AdminInput
                    data-field={`citations.${index}.${field}`}
                    value={item[field]}
                    onChange={event => {
                      const value = event.currentTarget.value;
                      setValues(current => ({
                        ...current,
                        citations: current.citations.map((source, i) =>
                          i === index ? { ...source, [field]: value } : source
                        ),
                      }));
                    }}
                  />
                </AdminField>
              ))}
              <button
                type="button"
                className="min-h-10 px-3 text-sm underline"
                aria-label={`${item.title || index + 1} 참고문헌 삭제`}
                onClick={() =>
                  setValues(current => ({ ...current, citations: current.citations.filter((_, i) => i !== index) }))
                }
              >
                삭제
              </button>
            </div>
          ))}
          <button
            type="button"
            className="min-h-10 justify-self-start rounded border border-border px-3 text-sm"
            onClick={() =>
              setValues(current => ({ ...current, citations: [...current.citations, { title: '', url: '' }] }))
            }
          >
            참고문헌 추가
          </button>
        </fieldset>
      )}
      {linksAvailable && (
        <fieldset disabled={!!busy || conflict} className="grid min-w-0 gap-3">
          <legend className="text-sm font-medium">배경지식</legend>
          <p className="text-sm text-muted-foreground">
            관리자 매거진 목록에서 보충할 공개 글을 찾고, 표시된 주소에서 맨 앞의 / 하나만 빼고 입력하세요.
          </p>
          {values.prerequisites.map((item, index) => (
            <div key={index} className="grid min-w-0 gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              {(['concept', 'slug'] as const).map(field => (
                <AdminField key={field} label={field === 'concept' ? '개념' : '보충 글 주소'}>
                  <AdminInput
                    data-field={`prerequisites.${index}.${field}`}
                    maxLength={field === 'concept' ? 120 : undefined}
                    value={item[field]}
                    onChange={event => {
                      const value = event.currentTarget.value;
                      setValues(current => ({
                        ...current,
                        prerequisites: current.prerequisites.map((link, i) =>
                          i === index
                            ? {
                                ...link,
                                [field]: value,
                                ...(field === 'slug' && {
                                  articleId: saved.prerequisites.find(original => original.slug === value)?.articleId,
                                }),
                              }
                            : link
                        ),
                      }));
                    }}
                  />
                </AdminField>
              ))}
              <button
                type="button"
                className="min-h-10 px-3 text-sm underline"
                aria-label={`${item.concept || index + 1} 연결 해제`}
                onClick={() =>
                  setValues(current => ({
                    ...current,
                    prerequisites: current.prerequisites.filter((_, i) => i !== index),
                  }))
                }
              >
                연결 해제
              </button>
            </div>
          ))}
          <button
            type="button"
            className="min-h-10 justify-self-start rounded border border-border px-3 text-sm"
            onClick={() =>
              setValues(current => ({
                ...current,
                prerequisites: [...current.prerequisites, { concept: '', slug: '', articleId: undefined }],
              }))
            }
          >
            보충 글 추가
          </button>
        </fieldset>
      )}
      {seriesAvailable && (
        <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2">
          <legend className="text-sm font-medium">연재</legend>
          <p className="text-sm text-muted-foreground sm:col-span-2">
            같은 연재의 글에는 같은 이름을 입력하세요. 두 칸을 비워 저장하면 연재에서 빠집니다.
          </p>
          <AdminField label="연재 이름" error={showFieldErrors && seriesNameError}>
            <AdminInput
              data-field="seriesName"
              value={values.seriesName}
              disabled={!!busy || conflict}
              onChange={event => {
                const seriesName = event.currentTarget.value;
                setValues(current => ({ ...current, seriesName }));
              }}
            />
          </AdminField>
          <AdminField label="회차 순서" error={showFieldErrors && seriesPositionError}>
            <AdminInput
              data-field="seriesPosition"
              inputMode="numeric"
              value={values.seriesPosition}
              disabled={!!busy || conflict}
              onChange={event => {
                const seriesPosition = event.currentTarget.value;
                setValues(current => ({ ...current, seriesPosition }));
              }}
            />
          </AdminField>
        </fieldset>
      )}
      {referencesAvailable && (
        <MagazineProductPicker
          references={values.productReferences}
          disabled={!!busy || conflict}
          onChange={productReferences => setValues(current => ({ ...current, productReferences }))}
        />
      )}
      {dirty && !conflict && (
        <p className="text-sm text-muted-foreground">
          {publishedAt
            ? '저장하면 변경 내용이 공개 글에 반영됩니다.'
            : '저장하지 않은 변경사항이 있습니다. 발행 전에 저장해주세요.'}
        </p>
      )}
      {imageUploading && (
        <p role="status" className="text-sm text-muted-foreground">
          본문 이미지를 업로드하고 있습니다. 완료 후 저장할 수 있습니다.
        </p>
      )}
      {hasPendingFields && !imageUploading && (
        <p role="status" className="text-sm text-muted-foreground">
          본문에서 편집 중인 링크나 이미지 내용을 적용하거나 취소하면{' '}
          {publishedAt ? '저장할 수 있습니다.' : '저장하고 발행할 수 있습니다.'}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-success">
          {message}
        </p>
      )}
      {conflict && (
        <section
          aria-label="저장 충돌 확인"
          className="flex min-w-0 flex-col gap-3 rounded-xl border border-warning-border bg-warning-subtle/40 p-4"
        >
          <p className="text-sm">다른 곳에서 저장한 내용과 내 초안을 확인한 뒤 기준을 선택해주세요.</p>
          <Button
            variant="contained"
            color="secondary"
            type="button"
            disabled={!!busy || uploading}
            onClick={() => void readLatest()}
          >
            {busy === 'reload' ? '확인 중...' : '최신 저장본 확인'}
          </Button>
          {latest && (
            <section aria-label="최신 저장본" className="flex min-w-0 flex-col gap-3">
              <h2 className="font-medium">최신 저장본</h2>
              <p>발행 상태: {latest.publishedAt ? '발행됨' : '초안(미발행)'}</p>
              {latest.publishedAt && !publishedAt && dirty && (
                <p className="text-sm">내 초안을 유지한 뒤 저장하면 변경 내용이 공개 글에 반영됩니다.</p>
              )}
              <p className="break-words">제목: {latest.title}</p>
              <p className="break-words">요약: {latest.summary || '없음'}</p>
              {citationsDirty && (
                <p className="text-sm [overflow-wrap:anywhere]">
                  최신 참고문헌 —{' '}
                  {latest.citations == null
                    ? '불러오지 못했습니다'
                    : latest.citations.map(item => item.title + ' (' + item.url + ')').join(', ') || '없음'}
                </p>
              )}
              {linksDirty && latest.prerequisites == null && (
                <p className="text-sm">
                  최신 배경지식 목록을 불러오지 못했습니다. 내 입력을 유지하려면 최신 저장본을 다시 확인해주세요.
                </p>
              )}
              {linksDirty && latest.prerequisites != null && (
                <p className="text-sm [overflow-wrap:anywhere]">
                  최신 배경지식 목록은{' '}
                  {latest.prerequisites.map(item => item.concept + ' (' + item.slug + ')').join(', ') || '없음'}입니다.
                  내 입력을 유지하면 이 목록을 덮어씁니다.
                </p>
              )}
              {latest.seriesSettings && (
                <p className="break-words">
                  연재:{' '}
                  {latest.seriesSettings.name
                    ? `${latest.seriesSettings.name} (${latest.seriesSettings.position})`
                    : '없음'}
                </p>
              )}
              {seriesDirty && <p className="text-sm">내 초안을 유지하면 입력한 연재와 회차 순서가 적용됩니다.</p>}
              {latest.backgroundImageUrl ? (
                <img
                  src={latest.backgroundImageUrl}
                  alt="최신 저장본 배경 이미지"
                  referrerPolicy="no-referrer"
                  className="max-h-48 max-w-full self-start rounded-lg border border-border object-contain"
                />
              ) : (
                <p className="text-sm text-muted-foreground">최신 저장본에 배경 이미지가 없습니다.</p>
              )}
              <Editor
                value={latest.content ?? ''}
                prepareHeadingAnchors={prepareMagazineEditorContent}
                disabled
                editable={false}
              />
              {textDirty && (
                <p className="text-sm">
                  내 초안을 유지해 저장하면 최신 저장본의 제목·요약·본문이 내 입력으로 바뀝니다.
                </p>
              )}
              {backgroundDirty && <p className="text-sm">배경 이미지 변경도 내 초안에 유지됩니다.</p>}
              {usageDirty && (
                <div className="text-sm wrap-anywhere">
                  <p>최신 실사용 기록</p>
                  {latest.usageRecord ? (
                    <dl>
                      {usageFields.map(key => (
                        <div key={key}>
                          <dt>{magazineUsageFields[key].label}</dt>
                          <dd className="whitespace-pre-wrap">{latest.usageRecord?.[key]}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p>없음</p>
                  )}
                  <p>내 초안을 유지하면 내가 입력한 실사용 기록이 적용됩니다.</p>
                </div>
              )}
              {latest.adminProductReferences != null && (
                <div className="flex min-w-0 flex-col gap-2">
                  <h3 className="text-sm font-medium">최신 저장본의 소개 서비스</h3>
                  <MagazineProductReferenceList references={latest.adminProductReferences} />
                </div>
              )}
              {productsDirty && <p className="text-sm">내 초안을 유지하면 내가 선택한 서비스와 순서가 적용됩니다.</p>}
              <Button
                variant="contained"
                color="secondary"
                type="button"
                disabled={!!busy || uploading}
                onClick={() => acceptLatest(true)}
              >
                최신 버전을 기준으로 내 초안 유지
              </Button>
              <Button
                variant="contained"
                color="secondary"
                type="button"
                disabled={!!busy || uploading}
                onClick={() => acceptLatest(false)}
              >
                내 입력을 최신 저장본으로 바꾸기
              </Button>
            </section>
          )}
        </section>
      )}
      {bodyMissing && (
        <p role="status" className="text-sm text-muted-foreground">
          본문이 비어 있어 발행할 수 없습니다. 글이나 이미지, 표를 넣고 저장한 뒤 발행해 주세요.
        </p>
      )}
      <AdminActions sticky error={error}>
        <Button as={Link} href="/magazines" variant="contained" color="secondary" disabled={!!busy}>
          목록
        </Button>
        <DraftPreview disabled={!!busy || uploading}>
          {() => (
            <MagazineArticle
              title={values.title}
              summary={values.summary}
              body={values.content}
              usage={
                usageRecord && !getMagazineUsageRecordError(usageRecord)
                  ? {
                      heading: '실사용 리뷰 기록',
                      entries: usageFields.map(key => ({
                        label: magazineUsageFields[key].label,
                        value: usageRecord[key],
                      })),
                    }
                  : null
              }
              badge="다른 매거진"
              contentLabel="매거진 본문"
              emptyLabel="아직 본문이 없습니다."
            />
          )}
        </DraftPreview>
        <Button
          type="submit"
          variant="contained"
          color={dirty ? 'primary' : 'secondary'}
          disabled={!!busy || uploading || hasPendingFields || !dirty || conflict}
        >
          {busy === 'save' ? '저장 중...' : '저장'}
        </Button>
        {!publishedAt && (
          <Button
            type="button"
            variant="contained"
            color={dirty ? 'secondary' : 'primary'}
            disabled={!!busy || uploading || hasPendingFields || dirty || conflict || bodyMissing}
            onClick={() => setPublishConfirmOpened(true)}
          >
            {busy === 'publish' ? '발행 중...' : '발행'}
          </Button>
        )}
      </AdminActions>
      <AdminConfirmDialog
        opened={publishConfirmOpened}
        tone="primary"
        title={`‘${values.title}’ 매거진을 발행할까요?`}
        confirmLabel="매거진 발행"
        onConfirm={() => {
          setPublishConfirmOpened(false);
          void publishMagazine();
        }}
        onCancel={() => setPublishConfirmOpened(false)}
      >
        {missingItems.length > 0 && <p className="text-warning">비어 있는 항목: {missingItems.join(', ')}</p>}
        <p>발행하면 서비스의 매거진에 공개됩니다. 관리 화면에서는 발행을 취소할 수 없습니다.</p>
      </AdminConfirmDialog>
      {leaveGuard}
    </form>
  );
}

export function MagazineEditSection({ slug }: { slug: string }) {
  const { data, loading, error, refetch } = useQuery(MagazineOnAdminEditorDocument, {
    variables: { slug },
    fetchPolicy: 'network-only',
  });
  let content;
  if (loading) content = <AdminLoadingState />;
  else if (error)
    content = (
      <AdminErrorState
        title="매거진을 불러오지 못했습니다."
        error={error}
        action={
          <Button
            variant="contained"
            color="secondary"
            type="button"
            onClick={() => {
              refetch().catch(() => {});
            }}
          >
            다시 시도
          </Button>
        }
      />
    );
  else if (!data?.tempMagazineBySlug) content = <AdminEmptyState title="매거진을 찾을 수 없습니다." />;
  else content = <MagazineEditor key={data.tempMagazineBySlug.id} magazine={data.tempMagazineBySlug} />;
  return (
    <AdminPanel className="max-w-4xl">
      <AdminSectionBody>{content}</AdminSectionBody>
      {data?.tempMagazineBySlug?.publishedAt && (
        <QuestionReview key={data.tempMagazineBySlug.id} magazineId={data.tempMagazineBySlug.id} />
      )}
    </AdminPanel>
  );
}
