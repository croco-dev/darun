import { createDomainError } from '@darun/utils-error';
import { registerEnumType } from 'type-graphql';
import { createHash } from 'node:crypto';
import { MAX_PAGE_SIZE } from './Connection';
import { Cursor } from './Cursor';
import { decodeTimestampCursor, encodeTimestampCursor } from './TimestampCursor';

export enum AdminListSort {
  NEWEST = 'NEWEST',
  RECENTLY_UPDATED = 'RECENTLY_UPDATED',
}

registerEnumType(AdminListSort, {
  name: 'AdminListSort',
  description: '관리자 목록의 정렬 순서. 같은 시각이면 ID 내림차순으로 이어집니다.',
  valuesConfig: {
    NEWEST: { description: '처음 등록한 시각이 최근인 순서.' },
    RECENTLY_UPDATED: { description: '마지막으로 저장한 시각이 최근인 순서.' },
  },
});

export type AdminListPosition = { readonly at: string; readonly id: string };

export type AdminListPage<Node> = {
  readonly items: readonly { readonly node: Node; readonly position: AdminListPosition }[];
  readonly hasNextPage: boolean;
  readonly totalCount: number;
};

const MAX_QUERY_LENGTH = 100;
const DEFAULT_PAGE_SIZE = 50;

const invalidArgs = (message: string) => createDomainError('pagination/invalid-connection-args', message);

export function adminListPageSize(first?: number | null): number {
  const size = first ?? DEFAULT_PAGE_SIZE;
  if (!Number.isInteger(size) || size < 1 || size > MAX_PAGE_SIZE) {
    throw invalidArgs(`한 번에 1~${MAX_PAGE_SIZE}개까지 조회할 수 있습니다.`);
  }
  return size;
}

/** Blank searches mean "no search"; the length cap bounds the unindexed substring scan. */
export function adminListQuery(query?: string | null): string | undefined {
  const trimmed = query?.normalize('NFC').trim();
  if (!trimmed) return undefined;
  if (trimmed.includes('\0') || Array.from(trimmed).length > MAX_QUERY_LENGTH) {
    throw invalidArgs(`검색어는 ${MAX_QUERY_LENGTH}자 이내로 입력해 주세요.`);
  }
  return trimmed;
}

/** Binds a cursor to the list and filters that produced it, so it cannot be replayed under other filters. */
export function adminListScope(list: string, filters: Record<string, unknown>): string {
  return `${list}:${createHash('sha256').update(JSON.stringify(filters)).digest('hex')}`;
}

export function decodeAdminListCursor(scope: string, after?: string | null): AdminListPosition | undefined {
  if (after == null) return undefined;
  const { createdAt, id } = decodeTimestampCursor(scope, after);
  return { at: createdAt, id };
}

const invalidCursor = () => createDomainError('pagination/invalid-cursor', '목록 커서가 올바르지 않습니다.');

/** For lists ordered by id alone; rejected the same way as the timestamp-ordered admin lists. */
export function encodeAdminListIdCursor(scope: string, id: string): string {
  return Cursor.encode({ scope, id }, ['scope', 'id']);
}

export function decodeAdminListIdCursor(scope: string, after?: string | null): string | undefined {
  if (after == null) return undefined;
  let decoded: { scope: string; id: string };
  try {
    decoded = Cursor.decode(after, ['scope', 'id'] as const, { allowLegacy: false });
  } catch (error) {
    if (error instanceof Error && error.message === 'pagination/invalid-cursor') throw invalidCursor();
    throw error;
  }
  if (decoded.scope !== scope || !decoded.id) throw invalidCursor();
  return decoded.id;
}

export function createAdminListConnection<Node>(scope: string, page: AdminListPage<Node>) {
  const edges = page.items.map(({ node, position }) => ({
    node,
    cursor: encodeTimestampCursor(scope, { createdAt: position.at, id: position.id }),
  }));
  return {
    edges,
    totalCount: page.totalCount,
    pageInfo: {
      hasNextPage: page.hasNextPage,
      hasPreviousPage: false,
      startCursor: edges[0]?.cursor,
      endCursor: edges[edges.length - 1]?.cursor,
    },
  };
}
