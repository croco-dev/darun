import { sql, type SQLWrapper } from 'drizzle-orm';

export function matchesScreenshotAssetReference(reference: SQLWrapper, assetKey: string) {
  const slash = assetKey.indexOf('/');
  const accountPrefix = assetKey.slice(0, slash + 1);
  const publicIdSuffix = assetKey.slice(slash);
  return sql<boolean>`(${reference} = ${assetKey} OR (
    starts_with(${reference}, ${accountPrefix})
    AND right(${reference}, char_length(${publicIdSuffix})) = ${publicIdSuffix}
  ))`;
}
