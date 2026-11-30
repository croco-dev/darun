import { readCloudinaryImageAsset } from '@darun/images-datasource';
import { isProductScreenshotUploadFolder } from '@darun/images-domain';
import type { ScreenshotImageAssets } from '@darun/products-domain';

export function createCloudinaryScreenshotImages(
  cloudName: string | undefined,
  environment: string
): ScreenshotImageAssets {
  const prefix = `${environment}/`;
  function identifyManaged(url: string) {
    const asset = readCloudinaryImageAsset(url);
    return asset && asset.cloud === cloudName ? asset : null;
  }
  return {
    identify: url => identifyManaged(url)?.key ?? null,
    identifyUpload(url, product) {
      const asset = identifyManaged(url);
      if (!asset?.direct) return null;
      const folder = asset.publicId.slice(0, asset.publicId.lastIndexOf('/'));
      return folder.startsWith(prefix) && isProductScreenshotUploadFolder(folder.slice(prefix.length), product)
        ? asset.key
        : null;
    },
  };
}
