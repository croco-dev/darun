import { SearchProductList } from '../../components';

type SearchProductResultProps = { query: string };

export const SearchProductResult = ({ query }: SearchProductResultProps) => <SearchProductList query={query} />;
