import { safeReaderFacingUrl } from './ProductDescriptionEvidenceProjector';

export function normalizeFileExtension(value: string): string | null {
  const extension = value.trim().replace(/^\./, '');
  return /^[a-z0-9]{1,16}$/i.test(extension) ? extension.toLowerCase() : null;
}

export function normalizeFileFormatSourceUrl(value: string): string | null {
  if (value.length > 2048 || /[\x00-\x1f\x7f]/.test(value)) return null;
  const url = safeReaderFacingUrl(value);
  return url && url.length <= 2048 ? url : null;
}
