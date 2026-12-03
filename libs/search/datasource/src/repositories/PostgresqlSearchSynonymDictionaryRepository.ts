import { type Drizzle, DrizzleToken } from '@darun/provider-database';
import {
  type SearchSynonymDictionary,
  type SearchSynonymDictionaryRepository,
  SearchSynonymDictionaryRepositoryToken,
  type SearchSynonymSnapshot,
} from '@darun/search-domain';
import { eq, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { searchSynonymDictionary } from '../entities/SearchSynonymDictionarySchema';

const dictionaryColumns = {
  revision: searchSynonymDictionary.revision,
  groups: searchSynonymDictionary.groups,
};
const singleton = eq(searchSynonymDictionary.id, 1);

function requireDictionary<T>(row: T | undefined): T {
  if (!row) throw new Error('Search synonym dictionary has not been initialized');
  return row;
}

@Service(SearchSynonymDictionaryRepositoryToken)
export class PostgresqlSearchSynonymDictionaryRepository implements SearchSynonymDictionaryRepository {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async readActive(): Promise<SearchSynonymSnapshot> {
    const [row] = await this.db
      .select({
        revision: searchSynonymDictionary.revision,
        terms: sql<
          string[][]
        >`jsonb_path_query_array(${searchSynonymDictionary.groups}, '$[*] ? (@.terms.size() > 0).terms')`,
      })
      .from(searchSynonymDictionary)
      .where(singleton);
    return requireDictionary(row);
  }

  async read(): Promise<SearchSynonymDictionary> {
    const [row] = await this.db.select(dictionaryColumns).from(searchSynonymDictionary).where(singleton);
    return requireDictionary(row);
  }

  async update(
    change: (current: SearchSynonymDictionary) => SearchSynonymDictionary
  ): Promise<SearchSynonymDictionary> {
    return this.db.transaction(async tx => {
      const [row] = await tx.select(dictionaryColumns).from(searchSynonymDictionary).where(singleton).for('update');
      const current = requireDictionary(row);
      const next = change(current);
      if (next === current) return current;
      try {
        await tx.update(searchSynonymDictionary).set(next).where(singleton);
      } catch {
        // Drizzle includes bound JSON values in its error message.
        throw new Error('Search synonym dictionary update failed');
      }
      return next;
    });
  }
}
