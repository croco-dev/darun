import { createDomainError } from '@darun/utils-error';

export enum ProductFlowError {
  NotFound = 'product-flow/not-found',
  InvalidArgs = 'product-flow/invalid-args',
  WritesDisabled = 'product-flow/writes-disabled',
  ScreenshotInUse = 'product-screenshot/in-use',
}

export const productFlowNotFound = () => createDomainError(ProductFlowError.NotFound);
export const productFlowInvalidArgs = (message?: string) => createDomainError(ProductFlowError.InvalidArgs, message);
export const productFlowWritesDisabled = () => createDomainError(ProductFlowError.WritesDisabled);
export const productScreenshotInUse = (flowTitles: readonly string[]) =>
  createDomainError(
    ProductFlowError.ScreenshotInUse,
    `연결된 플로에서 화면을 먼저 빼 주세요. 연결된 플로: ${flowTitles.join(', ')}`
  );
