const fewerEvidence = '계속 실패하면 「생성 근거 선택」에서 근거를 줄여 주세요.';

// 작업에는 코드가 아니라 서버가 던진 오류 문장이 저장된다.
const failures: readonly (readonly [stored: RegExp, notice: string])[] = [
  [
    /^RETRY_EXHAUSTED$/,
    `여러 번 시도했지만 제한 시간 안에 소개를 만들지 못했습니다. 다시 생성할 수 있습니다. ${fewerEvidence}`,
  ],
  [
    /^(소개 생성 작업 실행 시간이|상품 설명 (초안 생성|검수) 요청이 시간) 초과되었습니다\.$/,
    `제한 시간 안에 소개를 만들지 못했습니다. 다시 생성할 수 있습니다. ${fewerEvidence}`,
  ],
  [
    /^LLM API key is not provided/,
    'LLM API 키가 없어 소개를 만들지 못했습니다. LLM 설정에서 키를 등록한 뒤 다시 생성해 주세요.',
  ],
  [
    /^커스텀 엔드포인트에는 기본 환경 키/,
    'LLM 설정의 API 키를 현재 엔드포인트에 쓸 수 없습니다. LLM 설정에서 공급자 전용 키를 등록한 뒤 다시 생성해 주세요.',
  ],
  [
    /^지원하지 않는 추론 강도입니다/,
    'LLM 설정의 추론 강도를 쓸 수 없습니다. LLM 설정에서 추론 강도를 바꾼 뒤 다시 생성해 주세요.',
  ],
  [/^저장된 LLM 설정을 읽지 못했습니다/, 'LLM 설정을 읽지 못했습니다. 잠시 후 다시 생성해 주세요.'],
  [
    /^429 /,
    'LLM 공급자의 사용 한도를 넘었습니다. 잠시 후 다시 생성해 주세요. 계속 실패하면 공급자의 잔액과 한도를 확인해 주세요.',
  ],
  [/^(408|5\d\d) /, 'LLM 공급자에 일시적인 오류가 있습니다. 잠시 후 다시 생성해 주세요.'],
  [
    /^4\d\d /,
    'LLM 공급자가 요청을 거절했습니다. LLM 설정의 API 키와 모델, 공급자의 잔액을 확인한 뒤 다시 생성해 주세요.',
  ],
  [
    /^(LLM provider failed for model:|Connection error\.$|Request timed out\.$)/,
    'LLM 공급자의 답을 받지 못했습니다. LLM 설정과 공급자 상태를 확인한 뒤 다시 생성해 주세요.',
  ],
  [
    /^(LLM completion is empty for model:|LLM (초안 생성|검수) 응답이 비어 있습니다|LLM 응답(에 마크다운|이 JSON)|JSON 파싱 실패:)/,
    'AI가 쓸 수 없는 답을 보냈습니다. 다시 생성해 주세요. 계속 실패하면 LLM 설정에서 모델을 바꿔 주세요.',
  ],
  [
    /^LLM completion was refused$/,
    'AI가 소개 작성을 거절했습니다. 「생성 근거 선택」에서 근거를 바꾸거나 소개를 직접 작성해 주세요.',
  ],
  [
    /^LLM completion did not finish$/,
    'AI의 답이 중간에 끊겼습니다. 「생성 근거 선택」에서 근거를 줄여 다시 생성해 주세요.',
  ],
  [
    /^(저장된 소개 근거 선택을 읽을 수 없습니다|지원하지 않는 소개 근거 선택 형식입니다|선택한 소개 근거)/,
    '선택한 소개 근거를 쓸 수 없습니다. 「생성 근거 선택」에서 다시 골라 주세요.',
  ],
  [/^소개 생성 근거 조회에 실패했습니다/, '소개 생성에 쓸 근거를 읽지 못했습니다. 잠시 후 다시 생성해 주세요.'],
  [
    /^소개 후보를 저장하지 못했습니다/,
    '만든 소개를 저장하지 못했습니다. 다시 생성해도 저장하지 못하면 시스템 담당자에게 알려 주세요.',
  ],
];

export function describeProductDescriptionJobFailure(job: {
  status: string;
  message?: string | null;
  error?: string | null;
}): string {
  if (job.status === 'superseded') return '제품 정보 변경으로 후보가 폐기되었습니다. 다시 생성해 주세요.';
  const stored = job.error;
  if (!stored) return job.message || 'AI 소개 생성에 실패했습니다.';
  return (
    failures.find(([pattern]) => pattern.test(stored))?.[1] ??
    'AI 소개 생성에 실패했습니다. LLM 작업 목록에서 원인을 확인해 주세요.'
  );
}
