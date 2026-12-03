import type { SearchSynonymGroup } from '@darun/search-domain';
import { sql } from 'drizzle-orm';
import { check, integer, jsonb, pgTable } from 'drizzle-orm/pg-core';

export const searchSynonymDictionary = pgTable(
  'search_synonym_dictionary',
  {
    id: integer('id').primaryKey(),
    revision: integer('revision').notNull(),
    groups: jsonb('groups').$type<SearchSynonymGroup[]>().notNull(),
  },
  table => [check('search_synonym_dictionary_singleton', sql`${table.id} = 1`)]
);
