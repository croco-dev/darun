import { expect, it } from 'vitest';
import { savedFilter } from '../features/explorer/SavedFilters';

it('keeps the applied filters without paging or external destinations', () => {
  expect(savedFilter('/flows?after=old&flowType=ONBOARDING&platform=IOS&trail=&focus=old')).toEqual({
    href: '/flows?platform=IOS&flowType=ONBOARDING',
    label: '플로 · iOS · 온보딩',
  });
  expect(savedFilter('/?screenType=HOME&platform=WEB&q=A%26B&view=screenshots')?.href).toBe(
    '/?q=A%26B&platform=WEB&screenType=HOME&view=screenshots'
  );
  expect(savedFilter('/apps?product=paper')?.href).toBe('/apps?product=paper');
  expect(savedFilter('/?capturePeriod=LAST_YEAR&screenLanguage=ko')?.label).toBe('화면 · 최근 1년 · 한국어');
  expect(savedFilter('//example.org?q=external')).toBeNull();
  expect(savedFilter('/flows?platform=INVALID&after=old')).toBeNull();
  expect(savedFilter('/flows?toScreenType=CHECKOUT&fromScreenType=SIGN_UP&after=old')?.href).toBe(
    '/flows?fromScreenType=SIGN_UP&toScreenType=CHECKOUT'
  );
});

it('distinguishes saved searches from app and flow filters with the same text', () => {
  expect(savedFilter('/apps?q=paper')?.label).not.toBe(savedFilter('/apps?product=paper')?.label);
  expect(savedFilter('/flows?q=온보딩')?.label).not.toBe(savedFilter('/flows?flowType=ONBOARDING')?.label);
});
