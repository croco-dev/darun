/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS config loaded by drizzle-kit. */
const { defineConfig } = require('drizzle-kit');

module.exports = defineConfig({
  dialect: 'postgresql',
  schema: [
    './src/adapters/HomeGoalResourcesSchema.ts',
    './src/adapters/SearchCandidatesSchema.ts',
    './src/adapters/ShortlistsSchema.ts',
    '../../libs/accounts/datasource/src/entities/ProfileSchema.ts',
    '../../libs/companies/datasource/src/entities/CompanySchema.ts',
    '../../libs/magazines/datasource/src/entities/MagazineSchema.ts',
    '../../libs/products/datasource/src/entities/*.ts',
    '../../libs/recommendation/datasource/src/entities/AlternativeProductSchema.ts',
    '../../libs/search/datasource/src/entities/SearchSynonymDictionarySchema.ts',
    '../../libs/translation/datasource/src/entities/*.ts',
    '../../libs/voting/datasource/src/entities/*.ts',
  ],
  out: './scripts/migrations',
});
