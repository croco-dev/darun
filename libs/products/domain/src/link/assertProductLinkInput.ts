import { productInvalidArgs } from '../errors/productError';
import { getProductLinkLengthError } from './ProductLinkLength';
import { isProductLinkUrl } from './ProductLinkUrl';

export function assertProductLinkInput({
  title,
  link,
  displayLink,
}: {
  title?: string;
  link?: string;
  displayLink?: string;
}): void {
  if (link !== undefined && !isProductLinkUrl(link)) throw productInvalidArgs('완전한 HTTP(S) URL을 입력해주세요.');
  const lengthError =
    getProductLinkLengthError('title', title ?? '') ??
    getProductLinkLengthError('link', link ?? '') ??
    getProductLinkLengthError('displayLink', displayLink ?? '');
  if (lengthError) throw productInvalidArgs(lengthError);
}
