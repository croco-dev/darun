import type { AdminCompanyPage, AdminCompanyPageQuery, CompanyRepository } from '@darun/companies-domain';
import { Company, CompanyRepositoryToken, companySearchArgs } from '@darun/companies-domain';
import {
  afterTimestampPosition,
  containsPattern,
  Drizzle,
  DrizzleToken,
  timestampPosition,
} from '@darun/provider-database';
import DataLoader from 'dataloader';
import { and, asc, count, desc, eq, exists, ilike, inArray, notExists, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { keyBy } from 'es-toolkit';
import { Inject, Service } from 'typedi';
import { companies, companyMerges } from '../entities/CompanySchema';

const originalCompany = alias(companies, 'original_company');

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
    const pattern = containsPattern(query);
    const originalNames = (condition: SQL) =>
      this.db
        .select({ id: companyMerges.sourceId })
        .from(companyMerges)
        .innerJoin(originalCompany, eq(originalCompany.id, companyMerges.sourceId))
        .where(and(eq(companyMerges.targetId, companies.id), condition));
    const archived = this.db
      .select({ id: companyMerges.sourceId })
      .from(companyMerges)
      .where(eq(companyMerges.sourceId, companies.id));
    return this.db
      .select()
      .from(companies)
      .where(
        and(
          notExists(archived),
          or(ilike(companies.name, pattern), exists(originalNames(ilike(originalCompany.name, pattern))))
        )
      )
      .orderBy(
        desc(exists(originalNames(sql`lower(${originalCompany.name}) = lower(${query})`))),
        desc(sql`lower(${companies.name}) = lower(${query})`),
        asc(companies.name),
        asc(companies.id)
      )
      .limit(limit)
      .then(res => res.map(row => this.mapper(row)));
  }

  async findAdminPage({ first, after, query }: AdminCompanyPageQuery): Promise<AdminCompanyPage> {
    const filter = query === undefined ? undefined : ilike(companies.name, containsPattern(query));
    const [rows, totals] = await Promise.all([
      this.db
        .select({ company: companies, position: timestampPosition(companies.createdAt) })
        .from(companies)
        .where(and(filter, after ? afterTimestampPosition(companies.createdAt, companies.id, after) : undefined))
        .orderBy(desc(companies.createdAt), desc(companies.id))
        .limit(first + 1),
      this.db.select({ value: count() }).from(companies).where(filter),
    ]);
    return {
      items: rows.slice(0, first).map(row => ({
        node: this.mapper(row.company),
        position: { at: row.position, id: row.company.id },
      })),
      hasNextPage: rows.length > first,
      totalCount: Number(totals[0]?.value ?? 0),
    };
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
