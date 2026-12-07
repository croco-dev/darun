import { isPublicProductId } from '@darun/products-datasource';
import type { RecentProductVotes } from '@darun/products-domain';
import type { Drizzle } from '@darun/provider-database';
import { voteRecords } from '@darun/voting-datasource';
import { and, asc, count, desc, gte, lt, sql } from 'drizzle-orm';

export class PostgresqlRecentProductVotes implements RecentProductVotes {
  constructor(private readonly db: Drizzle) {}

  async findTop(startsAt: Date, endsAt: Date, limit: number) {
    const voteCount = count();
    return this.db
      .select({ productId: voteRecords.targetId, voteCount })
      .from(voteRecords)
      .where(
        and(
          // Vote writes cast clock_timestamp() to timestamp in the database session's time zone.
          gte(voteRecords.createdAt, sql`${startsAt.toISOString()}::timestamptz::timestamp`),
          lt(voteRecords.createdAt, sql`${endsAt.toISOString()}::timestamptz::timestamp`),
          isPublicProductId(voteRecords.targetId)
        )
      )
      .groupBy(voteRecords.targetId)
      .orderBy(desc(voteCount), asc(voteRecords.targetId))
      .limit(limit);
  }
}
