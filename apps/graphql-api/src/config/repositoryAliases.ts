import { type ScreenshotUploadProductReader, ScreenshotUploadProductReaderToken } from '@darun/images-domain';
import { MagazineProductCatalogToken } from '@darun/magazines-datasource';
import {
  ProductRepositoryToken,
  type RankedProductVoteRepository,
  RankedProductVoteRepositoryToken,
  RecentProductVotesToken,
} from '@darun/products-domain';
import { DrizzleToken } from '@darun/provider-database';
import { type SearchProductVoteRepository, SearchProductVoteRepositoryToken } from '@darun/search-domain';
import { VoteRepositoryToken } from '@darun/voting-domain';
import { Container, ContainerInstance } from 'typedi';
import { postgresqlMagazineProductCatalog } from '../adapters/PostgresqlMagazineProductCatalog';
import { PostgresqlRecentProductVotes } from '../adapters/PostgresqlRecentProductVotes';

export function registerRepositoryAliases(): void {
  Container.set(MagazineProductCatalogToken, postgresqlMagazineProductCatalog);
  Container.set({
    id: ScreenshotUploadProductReaderToken,
    factory: (container: ContainerInstance): ScreenshotUploadProductReader => container.get(ProductRepositoryToken),
  });
  Container.set({
    id: RankedProductVoteRepositoryToken,
    factory: (container: ContainerInstance): RankedProductVoteRepository => container.get(VoteRepositoryToken),
  });
  Container.set({
    id: RecentProductVotesToken,
    factory: (container: ContainerInstance) => new PostgresqlRecentProductVotes(container.get(DrizzleToken)),
  });
  Container.set({
    id: SearchProductVoteRepositoryToken,
    factory: (container: ContainerInstance): SearchProductVoteRepository => container.get(VoteRepositoryToken),
  });
}
