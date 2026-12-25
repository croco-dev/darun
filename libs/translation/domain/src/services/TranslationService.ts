import { Inject, Service } from 'typedi';
import type {
  ProductNameLookup,
  ProductNameMatch,
  TranslationRepository,
  UpsertTranslationParams,
} from '../repositories/TranslationRepository';
import { TranslationRepositoryToken } from '../repositories/TranslationRepository';
import { productTranslationFields, selectTranslation } from './productTranslationReview';

async function readAvailable<T>(read: Promise<T> | T): Promise<T | undefined> {
  try {
    return await read;
  } catch (error) {
    console.error('Failed to read a translation source:', error);
    return undefined;
  }
}

type TranslationEntry = {
  entityId: string;
  field: string;
  koreanValue: string;
};

@Service()
export class TranslationService {
  constructor(
    @Inject(TranslationRepositoryToken)
    private readonly translationRepository: TranslationRepository
  ) {}

  async upsertTranslation(params: UpsertTranslationParams): Promise<void> {
    await this.translationRepository.upsert(params);
  }

  async upsertTranslations(paramsList: UpsertTranslationParams[]): Promise<void> {
    await this.translationRepository.upsertMany(paramsList);
  }

  findProductsByName(params: ProductNameLookup): Promise<ProductNameMatch[]> {
    return this.translationRepository.findProductsByName(params);
  }

  async getTranslation(params: {
    entityType: string;
    entityId: string;
    locale: string;
    field: string;
    koreanValue: string;
  }): Promise<string> {
    const { entityType, entityId, locale, field, koreanValue } = params;

    if (locale === 'ko') {
      return koreanValue;
    }

    try {
      const [machine, overrides] = await Promise.all([
        readAvailable(this.translationRepository.findOne({ entityType, entityId, locale, field })),
        readAvailable(this.readOverrides(entityType, locale, [{ entityId, field }])),
      ]);
      return selectTranslation(
        koreanValue,
        field,
        machine ?? undefined,
        overrides?.find(row => row.field === field)
      ).value;
    } catch (error) {
      console.error('Failed to fetch translation, falling back to default value:', error);
    }

    return koreanValue;
  }

  async getTranslations(params: {
    entityType: string;
    locale: string;
    entries: TranslationEntry[];
  }): Promise<Map<string, string>> {
    const { entityType, locale, entries } = params;

    if (entries.length === 0) {
      return new Map();
    }

    const fallbackTranslations = new Map(entries.map(entry => [`${entry.entityId}:${entry.field}`, entry.koreanValue]));

    if (locale === 'ko') {
      return fallbackTranslations;
    }

    try {
      const entities = entries.map(({ entityId, field }) => ({ entityId, field }));
      const [machineRows, overrideRows] = await Promise.all([
        readAvailable(this.translationRepository.findMany({ entityType, locale, entities })),
        readAvailable(this.readOverrides(entityType, locale, entities)),
      ]);

      const key = ({ entityId, field }: { entityId: string; field: string }) => `${entityId}:${field}`;
      const machines = new Map(machineRows?.map(row => [key(row), row]));
      const overrides = new Map(overrideRows?.map(row => [key(row), row]));
      for (const entry of entries) {
        const entryKey = key(entry);
        fallbackTranslations.set(
          entryKey,
          selectTranslation(entry.koreanValue, entry.field, machines.get(entryKey), overrides.get(entryKey)).value
        );
      }
    } catch (error) {
      console.error('Failed to fetch translations, falling back to default values:', error);
    }

    return fallbackTranslations;
  }

  private readOverrides(entityType: string, locale: string, entries: Array<{ entityId: string; field: string }>) {
    if (entityType !== 'Product' || locale !== 'en') return [];
    const requested = entries.filter(({ field }) => productTranslationFields.some(supported => supported === field));
    return requested.length ? this.translationRepository.findProductOverrides(requested) : [];
  }
}
