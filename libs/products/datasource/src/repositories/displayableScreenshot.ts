import { and, ne, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { productScreenshots } from '../entities/ProductScreenshotsSchema';

/** 별칭을 붙인 화면에도 같은 표시 가능 조건을 적용하기 위한 공용 조각. */
export function displayableScreenshotOf(shot: { id: AnyPgColumn; imageUrl: AnyPgColumn }) {
  return and(ne(shot.id, ''), sql<boolean>`${shot.imageUrl} ~ '[^[:space:]]'`)!;
}

export const displayableScreenshot = displayableScreenshotOf(productScreenshots);
