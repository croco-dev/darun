import { CompanyRepository } from '@darun/companies-domain';
import { Company, CompanyRepositoryToken, companySearchArgs } from '@darun/companies-domain';
import { Drizzle } from '@darun/provider-database';
import { DrizzleToken } from '@darun/provider-database';
import DataLoader from 'dataloader';
import { asc, count, desc, ilike, inArray, sql } from 'drizzle-orm';
import { keyBy } from 'es-toolkit';
import { Inject, Service } from 'typedi';
import { companies } from '../entities/CompanySchema';

@Service(CompanyRepositoryToken)
export class PostgresqlCompanyRepository implements CompanyRepository {
  private companyIdLoader: DataLoader<string, Company | null>;

  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {
    this.companyIdLoader = new DataLoader<string, Company | null>(
      async (companyIds: readonly string[]) => {
        const docs = await this.db
          .select()
          .from(companies)
          .where(inArray(companies.id, [...companyIds]));

        const groupByDocs = keyBy(docs, doc => doc.id);
        return companyIds.map(companyId => {
          const companySchema = groupByDocs[companyId];
          return companySchema ? this.mapper(companySchema) : null;
        });
      },
      {
        cache: false,
      }
    );
  }

  async insert(values: Company): Promise<Company | null> {
    return this.db.transaction(async tx => {
      const inserted = await tx.insert(companies).values(values).returning();

      return this.mapper(inserted[0]);
    });
  }

  async findById(id: string): Promise<Company | null> {
    return this.companyIdLoader.load(id);
  }

  async findByName(name: string, first?: number | null): Promise<Company[]> {
    const { query, first: limit } = companySearchArgs({ query: name, first });
    if (!query) return [];
    const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
    return this.db
      .select()
      .from(companies)
      .where(ilike(companies.name, pattern))
      .orderBy(desc(sql`lower(${companies.name}) = lower(${query})`), asc(companies.name), asc(companies.id))
      .limit(limit)
      .then(res => res.map(row => this.mapper(row)));
  }

  async findAllWithPagination(page: number = 1, limit: number = 50): Promise<{ data: Company[]; total: number }> {
    const offset = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.db
        .select()
        .from(companies)
        .orderBy(desc(companies.createdAt), desc(companies.id))
        .limit(limit)
        .offset(offset)
        .then(res => res.map(row => this.mapper(row))),
      this.db
        .select({ count: count() })
        .from(companies)
        .then(res => Number(res[0]?.count ?? 0)),
    ]);

    return {
      data,
      total,
    };
  }

  private mapper<CompanyType extends typeof companies.$inferSelect | typeof companies.$inferInsert>(
    schema: CompanyType
  ): Company {
    return new Company({
      ...schema,
      startAt: schema.startAt ?? undefined,
    });
  }
}
