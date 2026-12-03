import 'reflect-metadata';

import { Container } from 'typedi';
import { afterEach, describe, expect, it } from 'vitest';
import { SearchableProductRepositoryToken } from '../repositories/SearchableProductRepository';
import { SearchProductVoteRepositoryToken } from '../repositories/SearchProductVoteRepository';
import { SearchSynonymDictionaryRepositoryToken } from '../services/SearchSynonymDictionary';
import { SearchProduct } from '../usecases/SearchProduct';

describe('search dependency container', () => {
  afterEach(() => {
    Container.remove(SearchProduct);
    Container.remove(SearchableProductRepositoryToken);
    Container.remove(SearchProductVoteRepositoryToken);
    Container.remove(SearchSynonymDictionaryRepositoryToken);
  });

  it('resolves search ranking services without treating clocks as Function services', () => {
    Container.set(SearchableProductRepositoryToken, {});
    Container.set(SearchProductVoteRepositoryToken, {});
    Container.set(SearchSynonymDictionaryRepositoryToken, {});

    expect(() => Container.get(SearchProduct)).not.toThrow();
  });
});
