export type LlmModel = 'nvidia/nemotron-3-super-120b-a12b:free' | 'x-ai/grok-4-fast' | (string & {});

export const DEFAULT_LLM_MODEL: LlmModel = 'nvidia/nemotron-3-super-120b-a12b:free';
export const DEFAULT_LLM_ENDPOINT = 'https://openrouter.ai/api/v1';

/**
 * 엔드포인트 입력을 정확한 base URL로 정규화한다.
 * trailing slash와 끝의 `/models` 경로를 제거해 base와 `/models` 조회 경로를 구분한다.
 */
export function normalizeLlmEndpointBase(endpoint: string): string {
  let base = endpoint.trim();
  while (base.endsWith('/')) {
    base = base.slice(0, -1);
  }
  if (base.endsWith('/models')) {
    base = base.slice(0, -'/models'.length);
    while (base.endsWith('/')) {
      base = base.slice(0, -1);
    }
  }
  return base;
}
