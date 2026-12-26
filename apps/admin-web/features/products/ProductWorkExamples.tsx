'use client';

import { gql } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  AdminWorkExamplesOnProductDocument,
  SaveWorkExampleOnProductDocument,
  type AdminWorkExamplesOnProductQuery,
  type WorkExampleKind,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import {
  AdminActions,
  AdminCheckbox,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminModal,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
  AdminSelect,
  AdminTextarea,
  useDiscardConfirmation,
} from '@darun/ui-admin';
import { type FormEvent, useId, useRef, useState } from 'react';

gql`
  query AdminWorkExamplesOnProduct($productId: ID!) {
    adminWorkExamples(productId: $productId) {
      id
      kind
      titleKo
      titleEn
      descriptionKo
      descriptionEn
      exampleUrl
      templateUrl
      published
    }
  }

  mutation SaveWorkExampleOnProduct($input: WorkExampleInput!) {
    saveWorkExample(input: $input) {
      id
      kind
      titleKo
      titleEn
      descriptionKo
      descriptionEn
      exampleUrl
      templateUrl
      published
    }
  }
`;

type WorkExample = AdminWorkExamplesOnProductQuery['adminWorkExamples'][number];

const kindLabels = {
  ROADMAP: '제품 로드맵',
  CONTRIBUTION_GUIDE: '오픈소스 기여 가이드',
} satisfies Record<WorkExampleKind, string>;

const localizedFields = [
  { lang: 'ko', label: '한국어', title: 'titleKo', description: 'descriptionKo' },
  { lang: 'en', label: '영어', title: 'titleEn', description: 'descriptionEn' },
] as const;

export function ProductWorkExamples({ productId }: { productId: string }) {
  const { data, loading, error, refetch } = useQuery(AdminWorkExamplesOnProductDocument, {
    variables: { productId },
    fetchPolicy: 'network-only',
  });
  const [editor, setEditor] = useState<WorkExample | null>();
  const [saved, setSaved] = useState(false);
  const examples = data?.adminWorkExamples;

  function openEditor(example: WorkExample | null) {
    setSaved(false);
    setEditor(example);
  }

  return (
    <AdminPanel className="max-w-2xl">
      <AdminSectionHeader
        title="등록된 예시"
        rightSide={
          <Button
            type="button"
            variant="contained"
            color="primary"
            size="sm"
            disabled={loading || !examples || !!error}
            onClick={() => openEditor(null)}
          >
            예시 추가
          </Button>
        }
      />
      <AdminSectionBody>
        <p className="text-sm text-muted-foreground">
          서비스와 예시가 모두 공개된 경우에만 자료집에 표시됩니다. 공개 상태는 저장하면 별도 배포 없이 바뀝니다.
        </p>
        <p role="status" className={saved ? 'text-sm font-medium text-foreground' : 'sr-only'}>
          {saved && '작업 예시를 저장했습니다.'}
        </p>
        {loading ? (
          <AdminLoadingState title="작업 예시를 불러오는 중…" />
        ) : error || !examples ? (
          <AdminErrorState
            title="작업 예시를 불러오지 못했습니다."
            error={error}
            action={
              <Button
                type="button"
                variant="contained"
                color="secondary"
                onClick={() => void refetch().catch(() => {})}
              >
                다시 시도
              </Button>
            }
          />
        ) : examples.length ? (
          <ul className="divide-y divide-border">
            {examples.map(example => (
              <li key={example.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0 break-words">
                  <p className="text-sm font-medium text-foreground">{example.titleKo}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {kindLabels[example.kind]} · {example.published ? '공개' : '비공개'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  size="sm"
                  className="shrink-0"
                  aria-label={`${example.titleKo} 수정`}
                  onClick={() => openEditor(example)}
                >
                  수정
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <AdminEmptyState title="등록된 작업 예시가 없습니다." />
        )}
      </AdminSectionBody>
      {editor !== undefined && (
        <WorkExampleEditor
          productId={productId}
          example={editor}
          onClose={() => setEditor(undefined)}
          onSaved={() => {
            setEditor(undefined);
            setSaved(true);
          }}
        />
      )}
    </AdminPanel>
  );
}

function WorkExampleEditor({
  productId,
  example,
  onClose,
  onSaved,
}: {
  productId: string;
  example: WorkExample | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [saveExample] = useMutation(SaveWorkExampleOnProductDocument, {
    update(cache, { data }) {
      const saved = data?.saveWorkExample;
      if (!saved) return;
      cache.updateQuery({ query: AdminWorkExamplesOnProductDocument, variables: { productId } }, current => {
        if (!current) return current;
        const examples = current.adminWorkExamples;
        return {
          adminWorkExamples: examples.some(item => item.id === saved.id)
            ? examples.map(item => (item.id === saved.id ? saved : item))
            : [...examples, saved],
        };
      });
    },
  });
  const saving = useRef(false);
  const [pending, setPending] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [dirty, setDirty] = useState(false);
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(dirty);
  const publishedHelpId = useId();

  function close() {
    if (!saving.current) confirmDiscard(onClose);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;

    const form = new FormData(event.currentTarget);
    const text = (name: string) => {
      const value = form.get(name);
      return typeof value === 'string' ? value : '';
    };
    saving.current = true;
    setPending(true);
    setSaveFailed(false);
    try {
      const result = await saveExample({
        variables: {
          input: {
            id: example?.id,
            productId,
            kind: form.get('kind') as WorkExampleKind,
            titleKo: text('titleKo'),
            titleEn: text('titleEn'),
            descriptionKo: text('descriptionKo'),
            descriptionEn: text('descriptionEn'),
            exampleUrl: text('exampleUrl'),
            templateUrl: text('templateUrl') || null,
            published: form.has('published'),
          },
        },
      });
      if (result.data?.saveWorkExample) onSaved();
      else setSaveFailed(true);
    } catch {
      setSaveFailed(true);
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <AdminModal opened onClose={close} title={example ? '작업 예시 수정' : '새 작업 예시'} maxWidth="max-w-2xl">
        <form
          className="flex flex-col gap-4"
          aria-busy={pending}
          onChange={() => setDirty(true)}
          onSubmit={event => void submit(event)}
        >
          <AdminField label="예시 유형">
            <AdminSelect name="kind" defaultValue={example?.kind ?? 'ROADMAP'} disabled={pending}>
              {Object.entries(kindLabels).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </AdminSelect>
          </AdminField>
          <div className="grid gap-4 sm:grid-cols-2">
            {localizedFields.map(({ lang, label, title, description }) => (
              <div key={lang} className="flex min-w-0 flex-col gap-4">
                <AdminField label={`${label} 제목`}>
                  <AdminInput name={title} lang={lang} defaultValue={example?.[title]} required disabled={pending} />
                </AdminField>
                <AdminField label={`${label} 설명`}>
                  <AdminTextarea
                    name={description}
                    lang={lang}
                    rows={3}
                    defaultValue={example?.[description]}
                    required
                    disabled={pending}
                  />
                </AdminField>
              </div>
            ))}
          </div>
          <AdminField label="예시 주소" help="https://로 시작하는 주소를 입력해 주세요.">
            <AdminInput name="exampleUrl" type="url" defaultValue={example?.exampleUrl} required disabled={pending} />
          </AdminField>
          <AdminField
            label="공식 템플릿 주소"
            optional
            help="공식 템플릿임을 확인한 경우에만 https:// 주소를 입력해 주세요."
          >
            <AdminInput name="templateUrl" type="url" defaultValue={example?.templateUrl ?? ''} disabled={pending} />
          </AdminField>
          <div className="flex flex-col gap-1.5">
            <AdminCheckbox
              name="published"
              label="공개"
              aria-describedby={publishedHelpId}
              defaultChecked={example?.published ?? false}
              disabled={pending}
            />
            <p id={publishedHelpId} className="text-xs text-muted-foreground">
              선택하지 않으면 비공개로 저장됩니다.
            </p>
          </div>
          {saveFailed && (
            <p role="alert" className="text-sm text-destructive">
              작업 예시를 저장하지 못했습니다. 입력 내용을 확인한 뒤 다시 저장해 주세요.
            </p>
          )}
          <AdminActions>
            <Button type="button" variant="contained" color="secondary" disabled={pending} onClick={close}>
              취소
            </Button>
            <Button type="submit" variant="contained" color="primary" disabled={pending}>
              {pending ? (example ? '저장 중…' : '추가 중…') : example ? '저장' : '추가'}
            </Button>
          </AdminActions>
        </form>
      </AdminModal>
      {discardGuard}
    </>
  );
}
