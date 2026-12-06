import { companies, companyCorrections, companyMerges } from '@darun/companies-datasource';
import { findProductsLinkedToCompany } from '@darun/products-datasource';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, desc, eq, lt } from 'drizzle-orm';
import { Inject, Service } from 'typedi';

type StoredCompany = typeof companies.$inferSelect;
type LinkedProduct = Awaited<ReturnType<typeof findProductsLinkedToCompany>>[number];
type CorrectionWrite = Pick<
  typeof companyCorrections.$inferInsert,
  'previous' | 'current' | 'actorId' | 'memo' | 'referenceUrl'
> & { startAt: Date | null };

const correctionPageSize = 50;

@Service()
export class PostgresqlCompanyCorrections {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async findDetail(id: string) {
    return this.db.transaction(
      async tx => {
        const [company] = await tx.select().from(companies).where(eq(companies.id, id));
        if (!company) return null;
        const linkedProducts = await findProductsLinkedToCompany(id, tx);
        const corrections = await tx
          .select()
          .from(companyCorrections)
          .where(eq(companyCorrections.companyId, id))
          .orderBy(desc(companyCorrections.version))
          .limit(correctionPageSize);
        return { company, linkedProducts, corrections };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' }
    );
  }

  async findOlderCorrections(id: string, beforeVersion: number) {
    const rows = await this.db
      .select()
      .from(companyCorrections)
      .where(and(eq(companyCorrections.companyId, id), lt(companyCorrections.version, beforeVersion)))
      .orderBy(desc(companyCorrections.version))
      .limit(correctionPageSize + 1);
    return { corrections: rows.slice(0, correctionPageSize), hasMore: rows.length > correctionPageSize };
  }

  async correct(
    id: string,
    prepare: (
      before: StoredCompany,
      readLinkedProducts: () => Promise<LinkedProduct[]>,
      merged: boolean
    ) => Promise<CorrectionWrite>
  ) {
    return this.db.transaction(async tx => {
      const [before] = await tx.select().from(companies).where(eq(companies.id, id)).for('update');
      if (!before) return null;
      const [merged] = await tx
        .select({ id: companyMerges.sourceId })
        .from(companyMerges)
        .where(eq(companyMerges.sourceId, id));
      const { startAt, ...audit } = await prepare(before, () => findProductsLinkedToCompany(id, tx), Boolean(merged));
      const { name, type, address } = audit.current;
      const version = before.version + 1;
      const [company] = await tx
        .update(companies)
        .set({ name, type, address, startAt, version })
        .where(eq(companies.id, id))
        .returning();
      const [correction] = await tx
        .insert(companyCorrections)
        .values({ companyId: id, version, ...audit })
        .returning();
      if (!company || !correction) throw new Error('Company correction did not persist');
      return { company, version, correction };
    });
  }
}
