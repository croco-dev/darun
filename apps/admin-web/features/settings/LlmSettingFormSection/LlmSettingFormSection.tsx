'use client';

import { gql } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  GetLlmSettingOnLlmSettingFormSectionDocument,
  UpdateLlmSettingOnLlmSettingFormSectionDocument,
} from '@darun/provider-graphql';
import { Button, Search } from '@darun/ui';
import {
  AdminActions,
  AdminConfirmDialog,
  AdminErrorState,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
  useUnsavedChangesGuard,
} from '@darun/ui-admin';
import {
  DEFAULT_LLM_ENDPOINT,
  DEFAULT_LLM_MODEL,
  LLM_THINKING_LEVELS,
  LLM_THINKING_LEVEL_REJECTION_MESSAGE,
  isLlmThinkingLevel,
  normalizeLlmEndpointBase,
} from '@darun/utils-llm/model';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { formatAsKst } from '../../../lib/datetime';
import { ModelSelectModal } from './ModelSelectModal';

gql`
  query GetLlmSettingOnLlmSettingFormSection {
    llmSetting {
      id
      endpoint
      apiKeyMasked
      braveApiKeyMasked
      model
      thinkingLevel
      updatedAt
    }
  }
`;

gql`
  mutation UpdateLlmSettingOnLlmSettingFormSection(
    $endpoint: String
    $apiKey: String
    $model: String
    $thinkingLevel: String
    $braveApiKey: String
  ) {
    updateLlmSetting(
      endpoint: $endpoint
      apiKey: $apiKey
      model: $model
      thinkingLevel: $thinkingLevel
      braveApiKey: $braveApiKey
    ) {
      id
      endpoint
      apiKeyMasked
      braveApiKeyMasked
      model
      thinkingLevel
      updatedAt
    }
  }
`;

export function LlmSettingFormSection() {
  const { data, loading, error, refetch } = useQuery(GetLlmSettingOnLlmSettingFormSectionDocument);

  if (loading) {
    return <AdminLoadingState />;
  }

  if (error) {
    return (
      <AdminErrorState
        title="설정을 불러오지 못했습니다"
        error={error}
        action={
          <Button type="button" onClick={() => refetch()} variant="contained" color="primary">
            <span className="whitespace-nowrap">다시 시도</span>
          </Button>
        }
      />
    );
  }

  const currentSetting = data?.llmSetting;

  return (
    <AdminPanel className="max-w-3xl">
      <AdminSectionHeader title="API 연동 및 기본 모델" />
      <AdminSectionBody>
        <LlmSettingForm
          key={currentSetting?.updatedAt ?? 'default'}
          currentSetting={currentSetting}
          onUpdated={refetch}
        />
      </AdminSectionBody>
    </AdminPanel>
  );
}

type LlmSettingData = {
  id: string;
  endpoint: string;
  apiKeyMasked?: string | null;
  braveApiKeyMasked?: string | null;
  model: string;
  thinkingLevel?: string | null;
  updatedAt: string;
};

export function resolveLlmFormDefaults(
  setting?: Partial<Pick<LlmSettingData, 'endpoint' | 'model' | 'thinkingLevel'>>
) {
  return {
    endpoint: setting?.endpoint || DEFAULT_LLM_ENDPOINT,
    model: setting?.model || DEFAULT_LLM_MODEL,
    thinkingLevel: setting?.thinkingLevel ?? '',
  };
}

function formatUpdatedAt(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  return formatAsKst(dateStr, 'YYYY-MM-DD HH:mm:ss');
}

function findEndpointError(endpoint: string): string | null {
  const trimmed = endpoint.trim();
  if (!trimmed) return 'API 엔드포인트를 입력해 주세요.';
  try {
    const { protocol } = new URL(trimmed);
    return protocol === 'http:' || protocol === 'https:'
      ? null
      : 'API 엔드포인트는 http:// 또는 https:// 로 시작해야 합니다.';
  } catch {
    return '올바른 URL 형식(예: https://openrouter.ai/api/v1)으로 입력해주세요.';
  }
}

type KeyRemoval = { label: string; masked: string; reason: string };

function findKeyRemovals({
  currentSetting,
  endpoint,
  apiKey,
  clearApiKey,
  clearBraveApiKey,
}: {
  currentSetting?: LlmSettingData;
  endpoint: string;
  apiKey: string;
  clearApiKey: boolean;
  clearBraveApiKey: boolean;
}): KeyRemoval[] {
  const removals: KeyRemoval[] = [];
  const apiKeyMasked = currentSetting?.apiKeyMasked;
  if (apiKeyMasked) {
    if (clearApiKey) {
      removals.push({ label: 'API 키', masked: apiKeyMasked, reason: '‘등록된 키 삭제’를 선택했습니다.' });
    } else if (
      !apiKey.trim() &&
      normalizeLlmEndpointBase(endpoint) !== normalizeLlmEndpointBase(currentSetting.endpoint)
    ) {
      removals.push({
        label: 'API 키',
        masked: apiKeyMasked,
        reason: '엔드포인트를 바꾸면서 새 API 키를 입력하지 않았습니다.',
      });
    }
  }
  if (clearBraveApiKey && currentSetting?.braveApiKeyMasked) {
    removals.push({
      label: 'Brave Search 키',
      masked: currentSetting.braveApiKeyMasked,
      reason: '‘등록된 키 삭제’를 선택했습니다. 이후에는 환경변수 BRAVE_API_KEY를 사용합니다.',
    });
  }
  return removals;
}

function LlmSettingForm({
  currentSetting,
  onUpdated,
}: {
  currentSetting?: LlmSettingData;
  onUpdated: () => Promise<unknown>;
}) {
  const [updateLlmSetting, { loading: isUpdating }] = useMutation(UpdateLlmSettingOnLlmSettingFormSectionDocument);

  // Saving compares with what this form opened with; the cached setting can change while the admin is editing.
  const [openedSetting] = useState(currentSetting);
  const defaults = resolveLlmFormDefaults(openedSetting);
  const [endpoint, setEndpoint] = useState(defaults.endpoint);
  const [apiKey, setApiKey] = useState('');
  const [clearApiKey, setClearApiKey] = useState(false);
  const [braveApiKey, setBraveApiKey] = useState('');
  const [clearBraveApiKey, setClearBraveApiKey] = useState(false);
  const [model, setModel] = useState(defaults.model);
  const [thinkingLevel, setThinkingLevel] = useState(defaults.thinkingLevel);
  const [isModelModalOpened, { open: openModelModal, close: closeModelModal }] = useDisclosure(false);
  const [pendingRemovals, setPendingRemovals] = useState<KeyRemoval[]>([]);
  const [endpointError, setEndpointError] = useState<string | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const [thinkingLevelError, setThinkingLevelError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const leaveGuard = useUnsavedChangesGuard(
    endpoint !== defaults.endpoint ||
      model !== defaults.model ||
      thinkingLevel !== defaults.thinkingLevel ||
      apiKey !== '' ||
      braveApiKey !== '' ||
      clearApiKey ||
      clearBraveApiKey
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpdating) {
      return;
    }

    setSubmitError(null);
    const nextEndpointError = findEndpointError(endpoint);
    const nextModelError = model.trim() ? null : '기본 모델을 입력해 주세요.';
    const nextThinkingLevelError =
      !thinkingLevel.trim() || isLlmThinkingLevel(thinkingLevel.trim()) ? null : LLM_THINKING_LEVEL_REJECTION_MESSAGE;
    setEndpointError(nextEndpointError);
    setModelError(nextModelError);
    setThinkingLevelError(nextThinkingLevelError);
    if (nextEndpointError || nextModelError || nextThinkingLevelError) return;

    // A save that would drop a stored key waits until the admin has seen which key goes and why.
    const removals = findKeyRemovals({
      currentSetting: openedSetting,
      endpoint,
      apiKey,
      clearApiKey,
      clearBraveApiKey,
    });
    if (removals.length > 0) {
      setPendingRemovals(removals);
      return;
    }
    void saveSetting();
  };

  const saveSetting = async () => {
    try {
      const resolvedApiKey = clearApiKey ? '' : apiKey.trim() || undefined;
      const resolvedBraveApiKey = clearBraveApiKey ? '' : braveApiKey.trim() || undefined;
      // A new key goes with the endpoint shown next to it, so it never reaches one another admin has just set.
      const nextEndpoint = endpoint.trim();
      const nextModel = model.trim();
      const nextThinkingLevel = thinkingLevel.trim();
      await updateLlmSetting({
        variables: {
          ...((nextEndpoint !== defaults.endpoint || resolvedApiKey) && { endpoint: nextEndpoint }),
          ...(resolvedApiKey !== undefined && { apiKey: resolvedApiKey }),
          ...(nextModel !== defaults.model && { model: nextModel }),
          ...(nextThinkingLevel !== defaults.thinkingLevel && { thinkingLevel: nextThinkingLevel }),
          ...(resolvedBraveApiKey !== undefined && { braveApiKey: resolvedBraveApiKey }),
        },
      });

      notifications.show({
        message: 'LLM 설정이 데이터베이스에 안전하게 저장되었습니다.',
        color: 'teal',
      });
      setClearApiKey(false);
      setApiKey('');
      setClearBraveApiKey(false);
      setBraveApiKey('');
      try {
        await onUpdated();
      } catch (refetchErr) {
        console.error('Failed to reload LLM settings after update:', refetchErr);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : '설정을 저장하지 못했습니다. 다시 저장해 주세요.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <AdminField
        label="API 엔드포인트 URL"
        htmlFor="endpoint"
        help="OpenAI 호환 API 주소 (기본값: https://openrouter.ai/api/v1)"
        error={endpointError}
      >
        <AdminInput
          id="endpoint"
          type="text"
          value={endpoint}
          disabled={isUpdating}
          onChange={e => setEndpoint(e.target.value)}
          placeholder="https://openrouter.ai/api/v1"
          className="font-mono"
          required
        />
      </AdminField>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="apiKey" className="text-sm font-medium text-foreground">
            API 키
          </label>
          {currentSetting?.apiKeyMasked && !clearApiKey && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => {
                setClearApiKey(true);
                setApiKey('');
              }}
              className="text-xs font-medium text-destructive hover:underline disabled:opacity-50"
            >
              등록된 키 삭제
            </button>
          )}
          {clearApiKey && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => setClearApiKey(false)}
              className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline disabled:opacity-50"
            >
              삭제 취소
            </button>
          )}
        </div>
        {clearApiKey ? (
          <div className="rounded-lg border border-destructive-border bg-destructive-subtle px-3 py-2 text-xs text-destructive">
            저장 시 등록된 API 키가 삭제됩니다.
          </div>
        ) : (
          <AdminInput
            id="apiKey"
            type="password"
            value={apiKey}
            disabled={isUpdating}
            onChange={e => setApiKey(e.target.value)}
            aria-describedby="apiKey-help"
            placeholder={
              currentSetting?.apiKeyMasked
                ? `등록됨 (${currentSetting.apiKeyMasked}) · 변경 시에만 입력`
                : '비워두면 기본 환경변수(OPEN_ROUTER_API_KEY) 사용'
            }
          />
        )}
        <p id="apiKey-help" className="text-xs text-muted-foreground">
          커스텀 엔드포인트는 해당 공급자 키가 필요하며, 엔드포인트 변경 시 비워두면 기존 키가 삭제됩니다.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="braveApiKey" className="text-sm font-medium text-foreground">
            Brave Search 키
          </label>
          {currentSetting?.braveApiKeyMasked && !clearBraveApiKey && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => {
                setClearBraveApiKey(true);
                setBraveApiKey('');
              }}
              className="text-xs font-medium text-destructive hover:underline disabled:opacity-50"
            >
              등록된 키 삭제
            </button>
          )}
          {clearBraveApiKey && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => setClearBraveApiKey(false)}
              className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline disabled:opacity-50"
            >
              삭제 취소
            </button>
          )}
        </div>
        {clearBraveApiKey ? (
          <div className="rounded-lg border border-destructive-border bg-destructive-subtle px-3 py-2 text-xs text-destructive">
            저장 시 등록된 Brave 키가 삭제되고 기본 환경변수(BRAVE_API_KEY)로 복원됩니다.
          </div>
        ) : (
          <AdminInput
            id="braveApiKey"
            type="password"
            value={braveApiKey}
            disabled={isUpdating}
            onChange={e => setBraveApiKey(e.target.value)}
            aria-describedby="braveApiKey-help"
            placeholder={
              currentSetting?.braveApiKeyMasked
                ? `등록됨 (${currentSetting.braveApiKeyMasked}) · 변경 시에만 입력`
                : '비워두면 환경변수(BRAVE_API_KEY) 사용'
            }
          />
        )}
        <p id="braveApiKey-help" className="text-xs text-muted-foreground">
          웹 검색 근거 수집용 키입니다.
        </p>
      </div>

      <AdminField label="기본 모델" htmlFor="model" error={modelError}>
        <div className="flex gap-2">
          <AdminInput
            id="model"
            type="text"
            value={model}
            disabled={isUpdating}
            onChange={e => setModel(e.target.value)}
            placeholder="google/gemini-2.5-flash"
            className="flex-1 font-mono"
            required
          />
          <Button
            type="button"
            variant="contained"
            color="secondary"
            onClick={openModelModal}
            disabled={isUpdating}
            className="inline-flex shrink-0 items-center gap-1.5"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">모델 목록</span>
          </Button>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {[
            { label: 'gemini-2.5-flash', value: 'google/gemini-2.5-flash' },
            { label: 'grok-4-fast', value: 'x-ai/grok-4-fast' },
            { label: 'gpt-4o-mini', value: 'openai/gpt-4o-mini' },
            { label: 'nemotron-super (무료)', value: 'nvidia/nemotron-3-super-120b-a12b:free' },
          ].map(opt => {
            const active = model === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={isUpdating}
                onClick={() => setModel(opt.value)}
                className={`rounded-md border px-2.5 py-1 text-xs font-mono transition disabled:opacity-50 select-none motion-reduce:transition-none ${
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-muted/60 text-foreground hover:border-border-strong hover:bg-muted'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </AdminField>

      <AdminField
        label="추론 강도"
        htmlFor="thinkingLevel"
        help="추론 지원 모델(Gemini, OpenAI o-series, Claude 등)에 전달하는 reasoning effort 값입니다."
        error={thinkingLevelError}
      >
        <AdminInput
          id="thinkingLevel"
          type="text"
          value={thinkingLevel}
          disabled={isUpdating}
          onChange={e => setThinkingLevel(e.target.value)}
          placeholder="비워두면 모델 기본값"
        />
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {[{ label: '기본값', value: '' }, ...LLM_THINKING_LEVELS.map(level => ({ label: level, value: level }))].map(
            opt => (
              <button
                key={opt.label}
                type="button"
                disabled={isUpdating}
                onClick={() => setThinkingLevel(opt.value)}
                className={`rounded-md border px-2.5 py-1 text-xs font-mono transition disabled:opacity-50 select-none motion-reduce:transition-none ${
                  thinkingLevel === opt.value
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-muted/60 text-foreground hover:border-border-strong hover:bg-muted'
                }`}
              >
                {opt.label}
              </button>
            )
          )}
        </div>
      </AdminField>

      <AdminActions
        sticky
        error={submitError}
        note={
          formatUpdatedAt(currentSetting?.updatedAt) && (
            <span className="tabular-nums">마지막 변경 {formatUpdatedAt(currentSetting?.updatedAt)}</span>
          )
        }
      >
        <Button type="submit" variant="contained" color="primary" disabled={isUpdating}>
          <span className="whitespace-nowrap">{isUpdating ? '저장 중...' : '저장'}</span>
        </Button>
      </AdminActions>

      <AdminConfirmDialog
        opened={pendingRemovals.length > 0}
        title="등록된 키를 지우고 저장할까요?"
        confirmLabel="키 지우고 저장"
        onConfirm={() => {
          setPendingRemovals([]);
          void saveSetting();
        }}
        onCancel={() => setPendingRemovals([])}
      >
        <p>저장하면 DB에 등록된 아래 키가 지워집니다. 다시 쓰려면 키를 새로 입력해야 합니다.</p>
        <ul className="grid gap-2">
          {pendingRemovals.map(removal => (
            <li key={removal.label} className="break-words">
              <span className="font-medium text-foreground">
                {removal.label} <span className="font-mono">{removal.masked}</span>
              </span>
              <span className="block">{removal.reason}</span>
            </li>
          ))}
        </ul>
      </AdminConfirmDialog>

      <ModelSelectModal
        opened={isModelModalOpened}
        onClose={closeModelModal}
        endpoint={endpoint}
        apiKey={apiKey}
        registeredKeyUnused={
          Boolean(currentSetting?.apiKeyMasked) &&
          !clearApiKey &&
          !apiKey.trim() &&
          normalizeLlmEndpointBase(endpoint) === normalizeLlmEndpointBase(defaults.endpoint)
        }
        selectedModel={model}
        onSelectModel={setModel}
      />
      {leaveGuard}
    </form>
  );
}
