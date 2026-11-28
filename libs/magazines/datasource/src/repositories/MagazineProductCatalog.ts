import type { Drizzle } from '@darun/provider-database';
import { Token } from 'typedi';

type Transaction = Parameters<Parameters<Drizzle['transaction']>[0]>[0];

export type MagazineProductCatalog = {
  allExist: (tx: Transaction, productIds: readonly string[]) => Promise<boolean>;
};

export const MagazineProductCatalogToken = new Token<MagazineProductCatalog>('MagazineProductCatalog');
