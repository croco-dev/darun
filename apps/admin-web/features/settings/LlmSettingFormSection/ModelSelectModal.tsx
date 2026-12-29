'use client';

import { AlertCircle, Check, Loader2, RefreshCw, Search, X, Zap } from '@darun/ui';
import { AdminModal } from '@darun/ui-admin';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type LlmModelItem = {
  id: string;
  name?: string;
  description?: string;
  context_length?: number;
  supported_parameters?: string[];
  pricing?: {
    prompt?: string;
    completion?: string;
  };
};

const EMPTY_MODELS: LlmModelItem[] = [];

function getStructuredOutputSupport(model: LlmModelItem): 'supported' | 'unsupported' | 'unknown' {
  if (!model.supported_parameters) return 'unknown';
  return model.supported_parameters.includes('structured_outputs') &&
    model.supported_parameters.includes('response_format')
    ? 'supported'
    : 'unsupported';
}

export type ModelSelectModalProps = {
  opened: boolean;
  onClose: () => void;
  endpoint: string;
  apiKey?: string;
  /** The saved provider key is masked here, so a lookup without a typed key goes out without it. */
  registeredKeyUnused?: boolean;
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
};

const FAST_RECOMMENDED_MODELS = [
  'google/gemini-2.5-flash',
  'google/gemini-2.0-flash-001',
  'x-ai/grok-4-fast',
  'openai/gpt-4o-mini',
  'anthropic/claude-3.5-haiku',
  'meta-llama/llama-3.3-70b-instruct',
];

const CATEGORIES = [
  { id: 'all', label: '전체' },
  { id: 'structured', label: '구조화 응답 지원' },
  { id: 'fast', label: '빠른 추천' },
  { id: 'free', label: '무료 (:free)' },
  { id: 'google', label: 'Google' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'xai', label: 'xAI' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'meta', label: 'Meta' },
] as const;

export function ModelSelectModal({
  opened,
  onClose,
  endpoint,
  apiKey,
  registeredKeyUnused = false,
  selectedModel,
  onSelectModel,
}: ModelSelectModalProps) {
  const modelEndpoint = endpoint.trim() || 'https://openrouter.ai/api/v1';
  const modelApiKey = apiKey?.trim() || undefined;
  const requestKey = JSON.stringify([modelEndpoint, modelApiKey]);
  const [modelState, setModelState] = useState<{
    key: string;
    models: LlmModelItem[];
    isLoading: boolean;
    error: string | null;
  } | null>(null);
  const currentState = modelState?.key === requestKey ? modelState : null;
  const models = currentState?.models ?? EMPTY_MODELS;
  const isLoading = opened && (!currentState || currentState.isLoading);
  const error = currentState?.error ?? null;
  const activeRequestRef = useRef<AbortController | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const fetchModels = useCallback(async () => {
    activeRequestRef.current?.abort();
    const controller = new AbortController();
    activeRequestRef.current = controller;
    const isCurrentRequest = () => activeRequestRef.current === controller && !controller.signal.aborted;
    lastFetchedKeyRef.current = null;
    setModelState({
      key: requestKey,
      models: [],
      isLoading: true,
      error: null,
    });

    try {
      // Never bypass server authorization or endpoint policy with a direct provider request.
      const proxyRes = await fetch('/api/llm/models', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: modelEndpoint,
          apiKey: modelApiKey,
        }),
      });

      const payload: unknown = await proxyRes.json().catch(() => null);
      if (!proxyRes.ok) {
        const message =
          payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
            ? payload.error
            : '모델 목록 조회에 실패했습니다.';
        throw new Error(message);
      }

      const rawList: unknown[] =
        payload && typeof payload === 'object' && 'data' in payload && Array.isArray(payload.data)
          ? payload.data
          : Array.isArray(payload)
            ? payload
            : [];

      const parsedModels: LlmModelItem[] = rawList
        .filter(
          (item): item is Record<string, unknown> =>
            item !== null &&
            typeof item === 'object' &&
            !Array.isArray(item) &&
            'id' in item &&
            (typeof item.id === 'string' || typeof item.id === 'number')
        )
        .map(item => {
          const pricing = item['pricing'];
          return {
            id: String(item['id']),
            name: typeof item['name'] === 'string' ? item['name'] : undefined,
            description: typeof item['description'] === 'string' ? item['description'] : undefined,
            context_length: typeof item['context_length'] === 'number' ? item['context_length'] : undefined,
            supported_parameters:
              Array.isArray(item['supported_parameters']) &&
              item['supported_parameters'].every((parameter: unknown) => typeof parameter === 'string')
                ? item['supported_parameters']
                : undefined,
            pricing:
              pricing && typeof pricing === 'object'
                ? {
                    prompt: 'prompt' in pricing && typeof pricing.prompt === 'string' ? pricing.prompt : undefined,
                    completion:
                      'completion' in pricing && typeof pricing.completion === 'string'
                        ? pricing.completion
                        : undefined,
                  }
                : undefined,
          };
        });

      if (!parsedModels.length) {
        throw new Error('조회된 모델 목록이 비어 있습니다. 엔드포인트 URL을 확인해주세요.');
      }

      if (!isCurrentRequest()) return;
      lastFetchedKeyRef.current = requestKey;
      setModelState({
        key: requestKey,
        models: parsedModels,
        isLoading: false,
        error: null,
      });
    } catch (err) {
      if (!isCurrentRequest()) return;
      setModelState({
        key: requestKey,
        models: [],
        isLoading: false,
        error: err instanceof Error ? err.message : '모델 목록을 불러오지 못했습니다.',
      });
    } finally {
      if (isCurrentRequest()) activeRequestRef.current = null;
    }
  }, [modelEndpoint, modelApiKey, requestKey]);

  useEffect(() => {
    if (!opened) return;
    const timer = setTimeout(() => {
      if (lastFetchedKeyRef.current !== requestKey) void fetchModels();
    }, 0);

    return () => {
      clearTimeout(timer);
      activeRequestRef.current?.abort();
      activeRequestRef.current = null;
    };
  }, [opened, fetchModels, requestKey]);

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return models.filter(m => {
      // Category filter
      if (selectedCategory === 'structured') {
        if (getStructuredOutputSupport(m) !== 'supported') return false;
      } else if (selectedCategory === 'fast') {
        const isFastPreset = FAST_RECOMMENDED_MODELS.some(preset => m.id.includes(preset));
        const isFlashOrFast = m.id.includes('flash') || m.id.includes('mini') || m.id.includes('fast');
        if (!isFastPreset && !isFlashOrFast) return false;
      } else if (selectedCategory === 'free') {
        if (!m.id.includes(':free')) return false;
      } else if (selectedCategory === 'google') {
        if (!m.id.includes('google') && !m.name?.toLowerCase().includes('gemini')) return false;
      } else if (selectedCategory === 'openai') {
        if (!m.id.includes('openai') && !m.name?.toLowerCase().includes('gpt')) return false;
      } else if (selectedCategory === 'anthropic') {
        if (!m.id.includes('anthropic') && !m.name?.toLowerCase().includes('claude')) return false;
      } else if (selectedCategory === 'xai') {
        if (!m.id.includes('x-ai') && !m.name?.toLowerCase().includes('grok')) return false;
      } else if (selectedCategory === 'deepseek') {
        if (!m.id.toLowerCase().includes('deepseek') && !m.name?.toLowerCase().includes('deepseek')) return false;
      } else if (selectedCategory === 'meta') {
        if (!m.id.includes('meta') && !m.id.includes('llama') && !m.name?.toLowerCase().includes('llama')) return false;
      }

      // Search query filter
      if (!q) return true;
      const idMatch = m.id.toLowerCase().includes(q);
      const nameMatch = m.name?.toLowerCase().includes(q) ?? false;
      const descMatch = m.description?.toLowerCase().includes(q) ?? false;
      return idMatch || nameMatch || descMatch;
    });
  }, [models, searchQuery, selectedCategory]);

  const handleSelect = (modelId: string) => {
    onSelectModel(modelId);
    onClose();
  };

  return (
    <AdminModal opened={opened} onClose={onClose} title="LLM 모델 선택" maxWidth="max-w-3xl">
      <div className="flex flex-col gap-3.5">
        {/* Endpoint & concise guidance */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          <span className="min-w-0 truncate">
            엔드포인트 <span className="font-mono text-foreground">{modelEndpoint}</span>
          </span>
          <button
            type="button"
            onClick={() => void fetchModels()}
            disabled={isLoading}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-medium text-foreground hover:bg-muted transition disabled:opacity-50 select-none motion-reduce:transition-none"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${isLoading ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
            새로고침
          </button>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') event.preventDefault();
            }}
            placeholder="모델명 또는 모델 ID 검색 (예: gemini, claude, gpt, grok)..."
            aria-label="모델 검색"
            className="w-full rounded-lg border border-border-strong bg-background py-2 pl-9 pr-9 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              aria-label="검색어 지우기"
            >
              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map(cat => {
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedCategory(cat.id)}
                className={`inline-flex min-h-8 items-center rounded-lg border px-2.5 py-1 text-xs font-medium transition select-none motion-reduce:transition-none ${
                  isSelected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-muted-foreground hover:border-border-strong hover:text-foreground'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Status / Count bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {isLoading ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                모델 목록을 불러오는 중...
              </span>
            ) : (
              <span className="tabular-nums">
                <strong className="text-foreground">{filteredModels.length.toLocaleString()}</strong>개
                {models.length > 0 && ` / 전체 ${models.length.toLocaleString()}개`} · 구조화 응답 지원·빠른 모델 권장
              </span>
            )}
          </span>
          {selectedModel && (
            <span className="max-w-xs truncate">
              선택됨 <span className="font-mono font-medium text-foreground">{selectedModel}</span>
            </span>
          )}
        </div>

        {/* Error View */}
        {error && (
          <div className="flex items-start gap-3 rounded-xl border border-destructive-border bg-destructive-subtle p-4 text-destructive">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
            <div className="flex-1">
              <div className="text-sm font-semibold">모델 목록 조회 실패</div>
              <div className="mt-0.5 text-xs text-destructive">{error}</div>
              {registeredKeyUnused && (
                <div className="mt-0.5 text-xs text-destructive">
                  등록된 API 키는 이 목록을 조회할 때 쓰지 않습니다. 공급자가 키를 요구하면 이 창을 닫고 API 키 칸에
                  키를 다시 입력한 뒤 열어 주세요.
                </div>
              )}
              <button
                type="button"
                onClick={() => void fetchModels()}
                className="mt-2 rounded-md border border-destructive-border bg-background px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive-subtle transition motion-reduce:transition-none"
              >
                다시 시도
              </button>
            </div>
          </div>
        )}

        {/* Model List View */}
        {!isLoading && !error && (
          <div className="max-h-[48vh] overflow-y-auto space-y-2 pr-1">
            {filteredModels.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-sm text-muted-foreground break-words [word-break:keep-all]">
                <p>{models.length === 0 ? '불러온 모델이 없습니다.' : '검색 조건과 일치하는 모델이 없습니다.'}</p>
                {(searchQuery || selectedCategory !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('all');
                    }}
                    className="cursor-pointer text-xs font-medium text-foreground underline"
                  >
                    검색 및 필터 초기화
                  </button>
                )}
              </div>
            ) : (
              filteredModels.map(model => {
                const isCurrent = model.id === selectedModel;
                const structuredOutputSupport = getStructuredOutputSupport(model);
                const isFree = model.id.includes(':free');
                const isFast =
                  FAST_RECOMMENDED_MODELS.some(p => model.id.includes(p)) ||
                  model.id.includes('flash') ||
                  model.id.includes('fast') ||
                  model.id.includes('mini');

                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => handleSelect(model.id)}
                    className={`group flex w-full flex-col gap-1.5 rounded-xl border p-3 text-left transition motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-1 ${
                      isCurrent
                        ? 'border-foreground bg-muted/60 ring-1 ring-foreground/10'
                        : 'border-border bg-background hover:border-border-strong hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="truncate font-mono text-sm font-semibold text-foreground underline-offset-2 group-hover:underline">
                          {model.id}
                        </span>
                        <span
                          className={`select-none whitespace-nowrap rounded border px-1.5 py-0.5 text-2xs font-medium ${
                            structuredOutputSupport === 'supported'
                              ? 'border-success-border bg-success-subtle text-success'
                              : structuredOutputSupport === 'unsupported'
                                ? 'border-destructive-border bg-destructive-subtle text-destructive'
                                : 'border-border bg-muted text-muted-foreground'
                          }`}
                        >
                          {structuredOutputSupport === 'supported'
                            ? '구조화 응답 지원'
                            : structuredOutputSupport === 'unsupported'
                              ? '구조화 응답 미지원'
                              : '구조화 응답 지원 여부 미확인'}
                        </span>
                        {isFast && (
                          <span className="inline-flex select-none items-center gap-0.5 whitespace-nowrap rounded border border-warning-border bg-warning-subtle px-1.5 py-0.5 text-2xs font-medium text-warning">
                            <Zap className="h-3 w-3 shrink-0" aria-hidden="true" />
                            빠른 응답
                          </span>
                        )}
                        {isFree && (
                          <span className="select-none whitespace-nowrap rounded border border-success-border bg-success-subtle px-1.5 py-0.5 text-2xs font-medium text-success">
                            FREE
                          </span>
                        )}
                        {model.context_length && (
                          <span className="select-none whitespace-nowrap rounded bg-muted px-1.5 py-0.5 font-mono text-2xs tabular-nums text-muted-foreground">
                            {Math.round(model.context_length / 1000)}k ctx
                          </span>
                        )}
                      </div>
                      {isCurrent && (
                        <span className="flex shrink-0 select-none items-center gap-1 whitespace-nowrap text-xs font-semibold text-success">
                          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                          선택됨
                        </span>
                      )}
                    </div>

                    {structuredOutputSupport !== 'supported' && (
                      <div
                        className={`text-xs leading-relaxed ${
                          structuredOutputSupport === 'unsupported' ? 'text-destructive' : 'text-muted-foreground'
                        }`}
                      >
                        {structuredOutputSupport === 'unsupported'
                          ? '서비스 소개 자동 작성·검수에 필요한 구조화 응답을 지원하지 않습니다.'
                          : '지원 정보가 없어 서비스 소개 자동 작성·검수에 사용할 수 있는지 확인이 필요합니다.'}
                      </div>
                    )}

                    {model.name && model.name !== model.id && (
                      <div className="text-xs font-medium text-foreground/80">{model.name}</div>
                    )}

                    {model.description && (
                      <div className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {model.description}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    </AdminModal>
  );
}
