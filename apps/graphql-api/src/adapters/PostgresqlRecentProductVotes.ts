import type { RecentProductVotes } from '@darun/products-domain';
import type { Drizzle } from '@darun/provider-database';
import { voteRecords } from '@darun/voting-datasource';
import { and, asc, count, desc, eq, getTableColumns, gte, lt, sql } from 'drizzle-orm';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';
import { productFromRow } from '../../../../libs/products/datasource/src/repositories/productFromRow';
import { publicProduct } from '../../../../libs/products/datasource/src/repositories/publicProduct';

export class PostgresqlRecentProductVotes implements RecentProductVotes {
  constructor(private readonly db: Drizzle) {}

  async findTop(startsAt: Date, endsAt: Date, limit: number) {
    const counts = this.db
      .select({ productId: voteRecords.targetId, voteCount: count().as('vote_count') })
      .from(voteRecords)
      .where(
        and(
          // Vote writes cast clock_timestamp() to timestamp in the database session's time zone.
          gte(voteRecords.createdAt, sql`${startsAt.toISOString()}::timestamptz::timestamp`),
          lt(voteRecords.createdAt, sql`${endsAt.toISOString()}::timestamptz::timestamp`)
        )
      )
      .groupBy(voteRecords.targetId)
      .as('recent_vote_counts');
    const rows = await this.db
      .select({ product: getTableColumns(products), voteCount: counts.voteCount })
      .from(counts)
      .innerJoin(products, eq(products.id, counts.productId))
      .where(publicProduct)
      .orderBy(desc(counts.voteCount), asc(counts.productId))
      .limit(limit);
    return rows.map(({ product, voteCount }) => ({ product: productFromRow(product), voteCount }));
  }
}
