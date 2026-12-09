export type { SearchableProductRepository } from './repositories/SearchableProductRepository';
export { SearchableProductRepositoryToken } from './repositories/SearchableProductRepository';
export type { SearchProductVoteRepository } from './repositories/SearchProductVoteRepository';
export { SearchProductVoteRepositoryToken } from './repositories/SearchProductVoteRepository';

export { ProductSearchMatchField, type ProductSearchMatch } from './entities/ProductSearchMatch';
export { SearchableProduct } from './entities/SearchableProduct';
export { SearchProduct } from './usecases/SearchProduct';
export {
  SearchSynonymDictionaryRepositoryToken,
  SearchSynonymDictionaryError,
  changeSearchSynonymDictionary,
  activeSearchSynonymSnapshot,
  type SearchSynonymDictionary,
  type SearchSynonymDictionaryRepository,
  type SearchSynonymChange,
  type SearchSynonymGroup,
  type SearchSynonymSnapshot,
} from './services/SearchSynonymDictionary';
