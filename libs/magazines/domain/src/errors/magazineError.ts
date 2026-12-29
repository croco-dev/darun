import { createDomainError } from '@darun/utils-error';

export enum MagazineError {
  NotFound = 'magazine/not-found',
  CreateFailed = 'magazine/create-failed',
  SlugAlreadyExists = 'magazine/slug-already-exists',
  UpdateFailed = 'magazine/update-failed',
  InvalidArgs = 'magazine/invalid-args',
  ProductReferenceUnavailable = 'magazine/product-reference-unavailable',
  RevisionConflict = 'magazine/revision-conflict',
}

export const magazineNotFound = () => createDomainError(MagazineError.NotFound);
export const magazineCreateFailed = () => createDomainError(MagazineError.CreateFailed);
export const magazineSlugAlreadyExists = () => createDomainError(MagazineError.SlugAlreadyExists);
export const magazineUpdateFailed = () => createDomainError(MagazineError.UpdateFailed);
export const magazineInvalidArgs = (message?: string) => createDomainError(MagazineError.InvalidArgs, message);
// Every list shares this code, so clients can offer the first page instead of treating it as a failure.
export const magazineInvalidCursor = () => createDomainError('pagination/invalid-cursor', 'Invalid magazine cursor');
export const magazineProductReferenceUnavailable = () =>
  createDomainError(MagazineError.ProductReferenceUnavailable, '찾을 수 없는 서비스가 있습니다.');

export const magazineRevisionConflict = () => createDomainError(MagazineError.RevisionConflict);
