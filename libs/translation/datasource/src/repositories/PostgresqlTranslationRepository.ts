import {
  isPublicProductId,
  isRegisteredName,
  productContentFieldRevision,
  withoutSpaces,
} from '@darun/products-datasource';
import { containsPattern, Drizzle, DrizzleToken } from '@darun/provider-database';
import {
  type ProductNameLookup,
  type ProductNameMatch,
  type TranslationRepository,
  type TranslationRow,
  type UpsertTranslationParams,
  TranslationRepositoryToken,
  productTranslationFields,
} from '@darun/translation-domain';
import DataLoader from 'dataloader';
import { and, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { translationOverrides } from '../entities/TranslationOverrideSchema';
import { translations } from '../entities/TranslationSchema';

type TranslationKey = Parameters<TranslationRepository['findOne']>[0];

const translationKey = ({ entityType, entityId, locale, field }: TranslationKey) =>
  JSON.stringify([entityType, entityId, locale, field]);

@Service(TranslationRepositoryToken)
export class PostgresqlTranslationRepository implements TranslationRepository {
  private readonly translationLoader = new DataLoader<TranslationKey, TranslationRow | null>(
    async keys => {
      const uniqueKeys = [...new Map(keys.map(key => [translationKey(key), key])).values()];
      const rows = await this.db
        .select()
        .from(translations)
        .where(
          or(
            ...uniqueKeys.map(({ entityType, entityId, locale, field }) =>
              and(
                eq(translations.entityType, entityType),
                eq(translations.entityId, entityId),
                eq(translations.locale, locale),
                eq(translations.field, field)
              )
            )
          )
        );
      const byKey = new Map(rows.map(row => [translationKey(row), row]));
      return keys.map(key => byKey.get(translationKey(key)) ?? null);
    },
    // Instances outlive GraphQL requests: batch reads without retaining translation values.
    { cache: false, maxBatchSize: 100 }
  );

  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async findOne(params: {
    entityType: string;
    entityId: string;
    locale: string;
    field: string;
  }): Promise<TranslationRow | null> {
    const { entityType, entityId, locale, field } = params;

    return this.db
      .select()
      .from(translations)
      .where(
        and(
          eq(translations.entityType, entityType),
          eq(translations.entityId, entityId),
          eq(translations.locale, locale),
          eq(translations.field, field)
        )
      )
      .limit(1)
      .then(rows => rows[0] ?? null);
  }

  async findMany(params: {
    entityType: string;
    locale: string;
    entities: Array<{
      entityId: string;
      field: string;
    }>;
  }): Promise<TranslationRow[]> {
    const { entityType, locale, entities } = params;

    if (entities.length === 0) {
      return [];
    }

    const uniquePairs = [
      ...new Map(entities.map(entity => [JSON.stringify([entity.entityId, entity.field]), entity])).values(),
    ];
    const rows = await Promise.all(
      uniquePairs.map(({ entityId, field }) => this.translationLoader.load({ entityType, entityId, locale, field }))
    );
    return rows.filter((row): row is TranslationRow => row !== null);
  }

  async findProductOverrides(entities: Array<{ entityId: string; field: string }>) {
    const selection = productTranslationFields.flatMap(field => {
      const ids = [...new Set(entities.filter(entry => entry.field === field).map(entry => entry.entityId))];
      if (!ids.length) return [];
      return [and(eq(translationOverrides.field, field), inArray(translationOverrides.entityId, ids))];
    });
    if (!selection.length) return [];
    return this.db
      .select({
        entityId: translationOverrides.entityId,
        field: translationOverrides.field,
        sourceHash: translationOverrides.sourceHash,
        value: translationOverrides.value,
        revision: translationOverrides.revision,
      })
      .from(translationOverrides)
      .where(
        and(
          eq(translationOverrides.entityType, 'Product'),
          eq(translationOverrides.locale, 'en'),
          isNotNull(translationOverrides.value),
          isPublicProductId(translationOverrides.entityId),
          eq(
            translationOverrides.sourceRevision,
            productContentFieldRevision(translationOverrides.entityId, translationOverrides.field)
          ),
          or(...selection)
        )
      );
  }

  async findProductsByName({ name, locale, limit }: ProductNameLookup): Promise<ProductNameMatch[]> {
    const spaceless = name.replace(/\s+/g, '');
    const nameIn = (table: typeof translations | typeof translationOverrides) =>
      sql`select ${table.entityId}, ${table.value} from ${table}
        where ${table.entityType} = 'Product' and ${table.locale} = ${locale} and ${table.field} = 'name'`;
    const entityId = sql<string>`names.entity_id`;
    const value = sql`names.value`;
    const exact = sql<boolean>`bool_or(${isRegisteredName(value, spaceless, withoutSpaces)})`;
    return this.db
      .select({ entityId, exact })
      .from(sql`(${nameIn(translations)} union all ${nameIn(translationOverrides)}) as names(entity_id, value)`)
      .where(and(sql`${withoutSpaces(value)} ilike ${containsPattern(spaceless)}`, isPublicProductId(entityId)))
      .groupBy(entityId)
      .orderBy(desc(exact), entityId)
      .limit(limit);
  }

  async upsert(params: UpsertTranslationParams): Promise<TranslationRow> {
    const [row] = await this.upsertMany([params]);
    if (!row) throw new Error('Translation upsert failed');
    return row;
  }

  async upsertMany(paramsList: UpsertTranslationParams[]): Promise<TranslationRow[]> {
    if (!paramsList.length) return [];
    return this.db.transaction(async tx => {
      const writes: UpsertTranslationParams[] = [];
      const unchanged: TranslationRow[] = [];
      const keys = new Set<string>();
      for (const params of paramsList) {
        const key = JSON.stringify([params.entityType, params.entityId, params.locale, params.field]);
        if (keys.has(key)) throw new Error('Duplicate translation write');
        keys.add(key);
      }
      for (const params of [...paramsList].sort((a, b) =>
        JSON.stringify([a.entityType, a.entityId, a.locale, a.field]).localeCompare(
          JSON.stringify([b.entityType, b.entityId, b.locale, b.field])
        )
      )) {
        const complete = [params.sourceHash, params.model, params.promptVersion].every(
          value => typeof value === 'string' && value.trim().length > 0
        );
        if (complete) {
          writes.push(params);
          continue;
        }
        const [existing] = await tx
          .select()
          .from(translations)
          .where(
            and(
              eq(translations.entityType, params.entityType),
              eq(translations.entityId, params.entityId),
              eq(translations.locale, params.locale),
              eq(translations.field, params.field)
            )
          )
          .for('update');
        if (!existing || existing.value !== params.value) {
          throw new Error('Translation value changes require sourceHash, model and promptVersion');
        }
        // A legacy same-value no-op cannot replace or erase the stored provenance.
        unchanged.push(existing);
      }
      if (!writes.length) return unchanged;
      const written = await tx
        .insert(translations)
        .values(writes)
        .onConflictDoUpdate({
          target: [translations.entityType, translations.entityId, translations.locale, translations.field],
          set: {
            value: sql`excluded.value`,
            sourceHash: sql`excluded.source_hash`,
            model: sql`excluded.model`,
            promptVersion: sql`excluded.prompt_version`,
            updatedAt: new Date(),
          },
        })
        .returning();
      return [...written, ...unchanged];
    });
  }

  async findByEntity(params: { entityType: string; entityId: string; locale: string }): Promise<TranslationRow[]> {
    const { entityType, entityId, locale } = params;

    return this.db
      .select()
      .from(translations)
      .where(
        and(
          eq(translations.entityType, entityType),
          eq(translations.entityId, entityId),
          eq(translations.locale, locale)
        )
      );
  }
}
