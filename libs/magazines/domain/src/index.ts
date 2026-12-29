export type {
  AdminMagazinePage,
  AdminMagazinePageQuery,
  AdminMagazinePosition,
  AdminMagazineStatus,
  MagazineRepository,
  Citation,
  CitationInput,
  PrerequisiteArticle,
  PrerequisiteInput,
} from './repositories/MagazineRepository';
export { MagazineRepositoryToken } from './repositories/MagazineRepository';

export { Magazine } from './entities/Magazine';
export type { MagazineUsageRecord } from './fields/magazineUsageRecord';
export {
  MagazineError,
  magazineCreateFailed,
  magazineInvalidArgs,
  magazineInvalidCursor,
  magazineProductReferenceUnavailable,
  magazineRevisionConflict,
  magazineNotFound,
  magazineSlugAlreadyExists,
  magazineUpdateFailed,
} from './errors/magazineError';
export { CreateMagazine } from './usecases/CreateMagazine';
export { EditMagazine } from './usecases/EditMagazine';
export { GetMagazine } from './usecases/GetMagazine';
export { GetAdminMagazinePage } from './usecases/GetAdminMagazinePage';
export { GetMagazineList } from './usecases/GetMagazineList';
export type { MagazineReading, MagazineReadingLink } from './repositories/MagazineReading';
export { GetPublishedMagazine } from './usecases/GetPublishedMagazine';
export { GetPublishedMagazineList } from './usecases/GetPublishedMagazineList';
export { PublishMagazine } from './usecases/PublishMagazine';

export { validatePublishedMagazinePage } from './repositories/PublishedMagazinePage';
export type {
  PublishedMagazineCursor,
  PublishedMagazinePage,
  MagazineSummary,
} from './repositories/PublishedMagazinePage';
