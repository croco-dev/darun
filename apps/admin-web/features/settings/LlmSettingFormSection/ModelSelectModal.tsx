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
  { id: 'fast', label: '⚡ 빠른 추천 (타임아웃 방지)' },
  { id: 'free', label: '무료 (:free)' },
  { id: 'google', label: 'Google (Gemini)' },
  { id: 'openai', label: 'OpenAI (GPT)' },
  { id: 'anthropic', label: 'Anthropic (Claude)' },
  { id: 'xai', label: 'xAI (Grok)' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'meta', label: 'Meta (Llama)' },
] as const;

export function ModelSelectModal({
  opened,
  onClose,
  endpoint,
  apiKey,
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
    <AdminModal opened={opened} onClose={onClose} title="LLM 모델 조회 및 선택 (/v1/models)" maxWidth="max-w-3xl">
      <div className="flex flex-col gap-4">
        {/* Endpoint Information & Timeout Notice */}
        <div className="p-3 bg-surface-50 rounded-xl border border-dark-100 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-dark-600">
            <span className="font-medium truncate">
              엔드포인트: <span className="font-mono text-dark-900">{modelEndpoint}</span>
            </span>
            <button
              type="button"
              onClick={() => void fetchModels()}
              disabled={isLoading}
              className="flex items-center gap-1 text-dark-700 hover:text-dark-900 font-medium px-2 py-0.5 rounded hover:bg-dark-200 transition disabled:opacity-50 select-none motion-reduce:transform-none"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${isLoading ? 'animate-spin motion-reduce:animate-none' : ''}`}
                aria-hidden="true"
              />
              새로고침
            </button>
          </div>
          <div className="flex items-start gap-1.5 text-xs text-warning bg-warning-subtle p-2 rounded-lg border border-warning-border">
            <Zap className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong>30초 타임아웃 방지 팁:</strong> 거대 무료 모델(`:free`)이나 추론 모델은 대기열 및 생각 시간으로
              인해 번역 요청 시 20~30초 제한을 초과하기 쉽습니다. 빠른 속도(2~5초)를 지원하는{' '}
              <strong>Gemini Flash, Grok Fast, GPT-4o-mini</strong> 등을 선택하시면 안정적으로 번역됩니다.
            </span>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search
            className="w-4 h-4 text-dark-400 absolute left-3 top-1/2 -translate-y-1/2 shrink-0"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="모델명 또는 모델 ID 검색 (예: gemini, claude, gpt, grok, llama)..."
            aria-label="모델 검색"
            className="w-full pl-9 pr-9 py-2 rounded-lg border border-dark-200 bg-white text-dark-900 text-sm focus:outline-none focus:ring-2 focus:ring-dark-900/30"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-400 hover:text-dark-700"
              aria-label="검색어 지우기"
            >
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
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
                className={`min-h-[32px] inline-flex items-center text-xs px-2.5 py-1 rounded-full border transition font-medium select-none motion-reduce:transform-none ${
                  isSelected
                    ? 'bg-dark-900 text-white border-dark-900'
                    : 'bg-white hover:bg-surface-100 text-dark-700 border-dark-200'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <p className="text-sm text-dark-600 leading-relaxed">
          서비스 소개 자동 작성·검수에는 구조화 응답이 필요합니다. 실제 지원 여부는 모델 제공업체에 따라 달라질 수
          있습니다.
        </p>

        {/* Status / Count bar */}
        <div className="flex items-center justify-between text-xs text-dark-500">
          <span>
            {isLoading ? (
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                모델 목록을 불러오는 중...
              </span>
            ) : (
              <span className="tabular-nums">
                검색 결과: <strong>{filteredModels.length.toLocaleString()}</strong>개{' '}
                {models.length > 0 && <span className="text-dark-400">(전체 {models.length.toLocaleString()}개)</span>}
              </span>
            )}
          </span>
          {selectedModel && (
            <span className="truncate max-w-xs">
              현재 선택: <span className="font-mono font-medium text-dark-900">{selectedModel}</span>
            </span>
          )}
        </div>

        {/* Error View */}
        {error && (
          <div className="p-4 bg-destructive-subtle border border-destructive-border rounded-xl text-destructive flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex-1">
              <div className="text-sm font-semibold">모델 목록 조회 실패</div>
              <div className="text-xs text-destructive mt-0.5">{error}</div>
              <button
                type="button"
                onClick={() => void fetchModels()}
                className="mt-2 text-xs font-medium text-destructive bg-background hover:bg-destructive-subtle border border-destructive-border px-2.5 py-1 rounded transition motion-reduce:transform-none"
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
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-center text-sm text-dark-500 break-words [word-break:keep-all]">
                <p>{models.length === 0 ? '불러온 모델이 없습니다.' : '검색 조건과 일치하는 모델이 없습니다.'}</p>
                {(searchQuery || selectedCategory !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('all');
                    }}
                    className="text-xs font-medium text-dark-700 underline hover:text-dark-900 cursor-pointer"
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
                    className={`w-full text-left p-3 rounded-xl border transition flex flex-col gap-1.5 group motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-1 ${
                      isCurrent
                        ? 'border-dark-900 bg-surface-50/70 ring-2 ring-dark-900/10'
                        : 'border-dark-200 bg-white hover:border-dark-400 hover:bg-surface-100/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className="font-mono text-sm font-semibold text-foreground group-hover:underline underline-offset-2 truncate">
                          {model.id}
                        </span>
                        <span
                          className={`text-xs font-medium px-1.5 py-0.5 rounded border select-none whitespace-nowrap ${
                            structuredOutputSupport === 'supported'
                              ? 'bg-success-subtle text-success border-success-border'
                              : structuredOutputSupport === 'unsupported'
                                ? 'bg-destructive-subtle text-destructive border-destructive-border'
                                : 'bg-dark-100 text-dark-600 border-dark-200'
                          }`}
                        >
                          {structuredOutputSupport === 'supported'
                            ? '구조화 응답 지원'
                            : structuredOutputSupport === 'unsupported'
                              ? '구조화 응답 미지원'
                              : '구조화 응답 지원 여부 미확인'}
                        </span>
                        {isFast && (
                          <span className="inline-flex items-center gap-0.5 text-2xs font-medium px-1.5 py-0.5 rounded bg-brown-50 text-brown-700 border border-brown-200 select-none whitespace-nowrap">
                            <Zap className="w-3 h-3 shrink-0" aria-hidden="true" />
                            빠른 응답
                          </span>
                        )}
                        {isFree && (
                          <span className="text-2xs font-medium px-1.5 py-0.5 rounded bg-success-subtle text-success border border-success-border select-none whitespace-nowrap">
                            FREE
                          </span>
                        )}
                        {model.context_length && (
                          <span className="text-2xs font-mono px-1.5 py-0.5 rounded bg-dark-100 text-dark-600 select-none whitespace-nowrap tabular-nums">
                            {Math.round(model.context_length / 1000)}k ctx
                          </span>
                        )}
                      </div>
                      {isCurrent && (
                        <span className="shrink-0 flex items-center gap-1 text-xs font-semibold text-success select-none whitespace-nowrap">
                          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                          선택됨
                        </span>
                      )}
                    </div>

                    {structuredOutputSupport !== 'supported' && (
                      <div className="text-sm text-destructive leading-relaxed">
                        {structuredOutputSupport === 'unsupported'
                          ? '서비스 소개 자동 작성·검수에 필요한 구조화 응답을 지원하지 않습니다.'
                          : '지원 정보가 없어 서비스 소개 자동 작성·검수에 사용할 수 있는지 확인이 필요합니다.'}
                      </div>
                    )}

                    {model.name && model.name !== model.id && (
                      <div className="text-xs font-medium text-dark-700">{model.name}</div>
                    )}

                    {model.description && (
                      <div className="text-xs text-dark-500 line-clamp-2 leading-relaxed">{model.description}</div>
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
