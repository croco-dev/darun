// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CompanyMergeHistory } from '../features/companies/CompanyMergePanel';

vi.mock('@darun/utils-router', () => ({ Link: 'a' }));

beforeEach(() => vi.stubEnv('TZ', 'America/Los_Angeles'));
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

it.each([
  ['2026-12-31T14:59:00.000Z', '2026-12-31 23:59 KST'],
  ['2026-12-31T15:00:00.000Z', '2027-01-01 00:00 KST'],
])('기기 시간대와 관계없이 통합 시각 %s를 %s로 표시한다', (mergedAt, shown) => {
  const facts = { __typename: 'AdminCompanyCorrectionValues', name: '회사', type: '', address: '', startAt: null };
  const receipt = {
    sourceId: 'source',
    targetId: 'target',
    actorId: 'fixture-actor',
    mergedAt,
    sourceFacts: facts,
    movedProducts: [],
  } as unknown as Parameters<typeof CompanyMergeHistory>[0]['receipt'];
  const { container } = render(<CompanyMergeHistory receipt={receipt} />);
  expect(container.textContent).toContain(`${shown} · 관리자 fixture-actor`);
});
