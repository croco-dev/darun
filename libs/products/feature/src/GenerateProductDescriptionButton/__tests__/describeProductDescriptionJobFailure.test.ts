import { expect, it } from 'vitest';
import { describeProductDescriptionJobFailure } from '../describeProductDescriptionJobFailure';

const describeFailure = (error: string | null) =>
  describeProductDescriptionJobFailure({ status: 'failed', message: 'AI 소개 생성에 실패했습니다.', error });

it.each([
  ['소개 생성 작업 실행 시간이 초과되었습니다.', '제한 시간 안에'],
  ['상품 설명 초안 생성 요청이 시간 초과되었습니다.', '제한 시간 안에'],
  ['상품 설명 검수 요청이 시간 초과되었습니다.', '제한 시간 안에'],
  ['저장된 LLM 설정을 읽지 못했습니다.', '잠시 후 다시 생성'],
  ['429 Rate limit exceeded', '잔액과 한도를 확인'],
  ['408 Your request timed out', '잠시 후 다시 생성'],
  ['503 status code (no body)', '잠시 후 다시 생성'],
  ['LLM completion is empty for model: sample', '쓸 수 없는 답'],
  ['JSON 파싱 실패: Unexpected token', '쓸 수 없는 답'],
  ['LLM completion was refused', '직접 작성'],
  ['LLM completion did not finish', '근거를 줄여'],
  ['저장된 소개 근거 선택을 읽을 수 없습니다.', '다시 골라'],
  ['선택한 소개 근거를 사용할 수 없습니다. 최신 근거를 확인해 주세요.', '다시 골라'],
  ['소개 생성 근거 조회에 실패했습니다 (snapshot). 잠시 후 다시 시도해 주세요.', '잠시 후 다시 생성'],
  ['소개 후보를 저장하지 못했습니다.', '담당자에게'],
])('저장된 실패 %s에 이유와 다음 행동을 알린다', (error, notice) => {
  expect(describeFailure(error)).toContain(notice);
});

it.each([
  'LLM API key is not provided (checked DB settings and environment variable)',
  '커스텀 엔드포인트에는 기본 환경 키(OPEN_ROUTER_API_KEY)를 사용할 수 없습니다. 해당 공급자 전용 키를 입력해주세요.',
  '지원하지 않는 추론 강도입니다. none, minimal, low, medium, high, xhigh, max 중에서 선택해 주세요.',
  '401 Incorrect API key provided',
  '402 Insufficient credits',
  '404 No endpoints found',
  'LLM provider failed for model: sample',
  'Connection error.',
])('다시 생성하기 전에 LLM 설정부터 확인하게 한다: %s', error => {
  expect(describeFailure(error)).toMatch(/LLM 설정.*뒤 다시 생성/);
});

it.each([
  'Category label is empty for category: sample',
  'sections 필드는 배열이어야 합니다.',
  'select * from products',
])('목록에 없는 실패 %s는 원래 값을 보이지 않고 원인을 볼 곳을 알린다', error => {
  expect(describeFailure(error)).toBe('AI 소개 생성에 실패했습니다. LLM 작업 목록에서 원인을 확인해 주세요.');
});

it('저장된 실패 값이 없으면 작업의 안내 문장을 보인다', () => {
  expect(describeFailure(null)).toBe('AI 소개 생성에 실패했습니다.');
});
