import { type MagazineProductCatalog } from '@darun/magazines-datasource';
import { inArray } from 'drizzle-orm';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';

export const postgresqlMagazineProductCatalog: MagazineProductCatalog = {
  async allExist(tx, productIds) {
    const rows = await tx
      .select({ id: products.id })
      .from(products)
      .where(inArray(products.id, [...productIds]))
      .orderBy(products.id)
      .for('key share');
    return rows.length === productIds.length;
  },
};
