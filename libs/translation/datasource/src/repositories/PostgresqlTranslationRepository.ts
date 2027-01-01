import {
  isPublicProductId,
  isRegisteredName,
  productContentFieldRevision,
  publicProductName,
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
  selectTranslation,
} from '@darun/translation-domain';
import DataLoader from 'dataloader';
import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/pg-core';
import { Inject, Service } from 'typedi';
import { translationOverrides } from '../entities/TranslationOverrideSchema';
import { translations } from '../entities/TranslationSchema';

type TranslationKey = Parameters<TranslationRepository['findOne']>[0];

const translationKey = ({ entityType, entityId, locale, field }: TranslationKey) =>
  JSON.stringify([entityType, entityId, locale, field]);

const isCurrentOverride = and(
  isNotNull(translationOverrides.value),
  eq(
    translationOverrides.sourceRevision,
    productContentFieldRevision(translationOverrides.entityId, translationOverrides.field)
  )
);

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

  async findProductOverrides(
    entities: Array<{ entityId: string; field: string }>,
    { includeHidden = false }: { includeHidden?: boolean } = {}
  ) {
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
          isCurrentOverride,
          includeHidden ? undefined : isPublicProductId(translationOverrides.entityId),
          or(...selection)
        )
      );
  }

  /** Only the name the English page shows counts, so a match on a replaced or outdated translation is dropped. */
  async findProductsByName({ name, locale, limit }: ProductNameLookup): Promise<ProductNameMatch[]> {
    const spaceless = name.replace(/\s+/g, '');
    const nameIn = (table: typeof translations | typeof translationOverrides) =>
      and(eq(table.entityType, 'Product'), eq(table.locale, locale), eq(table.field, 'name'));
    const names = this.db.$with('names').as(
      unionAll(
        this.db
          .select({
            entityId: translations.entityId,
            origin: sql<'machine' | 'manual'>`'machine'`.as('origin'),
            value: translations.value,
            sourceHash: translations.sourceHash,
          })
          .from(translations)
          .where(nameIn(translations)),
        this.db
          .select({
            entityId: translationOverrides.entityId,
            origin: sql<'machine' | 'manual'>`'manual'`.as('origin'),
            value: sql<string>`${translationOverrides.value}`.as('value'),
            sourceHash: translationOverrides.sourceHash,
          })
          .from(translationOverrides)
          .where(and(nameIn(translationOverrides), isCurrentOverride))
      )
    );
    const isMatch = sql<boolean>`${withoutSpaces(names.value)} ilike ${containsPattern(spaceless)}`;
    const rows = await this.db
      .with(names)
      .select({
        entityId: names.entityId,
        source: publicProductName(names.entityId),
        origin: names.origin,
        value: names.value,
        sourceHash: names.sourceHash,
        matches: isMatch,
        exact: isRegisteredName(names.value, spaceless, withoutSpaces),
      })
      .from(names)
      .where(
        and(
          inArray(names.entityId, this.db.select({ entityId: names.entityId }).from(names).where(isMatch)),
          isPublicProductId(names.entityId)
        )
      )
      .orderBy(names.entityId);
    const byOrigin = (origin: 'machine' | 'manual') =>
      new Map(rows.filter(row => row.origin === origin).map(row => [row.entityId, row]));
    const machines = byOrigin('machine');
    const manuals = byOrigin('manual');
    const shown = rows.filter(
      ({ entityId, source, origin, matches }) =>
        matches && origin === selectTranslation(source, 'name', machines.get(entityId), manuals.get(entityId)).origin
    );
    return [...shown.filter(row => row.exact), ...shown.filter(row => !row.exact)]
      .slice(0, limit)
      .map(({ entityId, exact }) => ({ entityId, exact }));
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
