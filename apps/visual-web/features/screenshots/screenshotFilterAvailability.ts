'use client';

import { useSessionJson } from '../layout/sessionJson';

/** Served by `app/api/screenshot-filter-counts`, which reads the counts from the API once per cache window. */
export const SCREENSHOT_FILTER_COUNTS_PATH = '/api/screenshot-filter-counts';

export type ScreenshotFilterParam = 'platform' | 'screenType' | 'element' | 'capturePeriod' | 'screenLanguage';

export type ScreenshotFilterCounts = ReadonlyMap<string, number>;

export function screenshotFilterCountKey(param: ScreenshotFilterParam, value: string) {
  return `${param}_${value}`;
}

/** Counts by `<filter param>_<value>`; `undefined` until they load, and on failure, so every filter stays available. */
export function useScreenshotFilterCounts(): ScreenshotFilterCounts | undefined {
  const body = useSessionJson(SCREENSHOT_FILTER_COUNTS_PATH);
  const counts: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'counts') : undefined;
  if (typeof counts !== 'object' || counts === null) return undefined;
  return new Map(
    Object.entries(counts).flatMap(([key, value]: [string, unknown]) =>
      typeof value === 'number' ? [[key, value] as const] : []
    )
  );
}

export const ALL_SCREENSHOTS_COUNT_KEY = 'all';

/**
 * Leaves out values that cannot narrow the list: no public screen, or every public screen. The value already in the
 * address stays so it can be seen and cleared, and a value without a count stays available.
 */
export function availableFilterOptions<TOption extends { readonly value: string }>(
  options: readonly TOption[],
  param: ScreenshotFilterParam,
  counts: ScreenshotFilterCounts | undefined,
  selected: string | null
): readonly TOption[] {
  if (!counts) return options;
  const total = counts.get(ALL_SCREENSHOTS_COUNT_KEY);
  return options.filter(option => {
    if (option.value === selected) return true;
    const count = counts.get(screenshotFilterCountKey(param, option.value));
    if (count === undefined) return true;
    return count > 0 && count !== total;
  });
}
