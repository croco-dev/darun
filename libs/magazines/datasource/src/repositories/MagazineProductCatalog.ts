import type { Drizzle } from '@darun/provider-database';
import type { SQL, SQLWrapper } from 'drizzle-orm';
import { Token } from 'typedi';

type Transaction = Parameters<Parameters<Drizzle['transaction']>[0]>[0];

export type MagazineProductCatalog = {
  allExist: (tx: Transaction, productIds: readonly string[]) => Promise<boolean>;
  isPublicProductId: (id: SQLWrapper) => SQL;
};

export const MagazineProductCatalogToken = new Token<MagazineProductCatalog>('MagazineProductCatalog');
