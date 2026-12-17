import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, eq, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';
import { publicProduct } from '../../../../libs/products/datasource/src/repositories/publicProduct';
import { searchCandidates } from './SearchCandidatesSchema';

@Service()
export class PostgresqlSearchCandidates {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  list() {
    return this.db
      .select({
        term: searchCandidates.term,
        phrases: searchCandidates.phrases,
        productId: searchCandidates.productId,
        productName: products.name,
      })
      .from(searchCandidates)
      .leftJoin(products, eq(searchCandidates.productId, products.id))
      .orderBy(asc(sql`${searchCandidates.term} COLLATE "C"`));
  }

  save(term: string, productId: string | null, phrases: string[]) {
    return this.db.transaction(async tx => {
      let productName: string | null = null;
      if (productId) {
        const [linked] = await tx
          .select({ name: products.name })
          .from(products)
          .where(and(eq(products.id, productId), publicProduct))
          .for('share');
        if (!linked) return null;
        productName = linked.name;
      }
      const [saved] = await tx
        .insert(searchCandidates)
        .values({ term, productId, phrases })
        .onConflictDoUpdate({
          target: searchCandidates.term,
          set: {
            productId,
            phrases: sql`ARRAY(
              SELECT phrase FROM unnest(${searchCandidates.phrases} || excluded.phrases) WITH ORDINALITY AS spellings(phrase, pos)
              GROUP BY phrase ORDER BY min(pos)
            )`,
          },
        })
        .returning();
      return { ...saved, productName };
    });
  }
}
