import { ImageDeleter } from '@darun/images-domain';
import { ImageDeleterToken } from '@darun/images-domain';
import cloudinary from 'cloudinary';
import { Service } from 'typedi';
import { readCloudinaryImageAsset } from './cloudinaryImageAsset';

@Service(ImageDeleterToken)
export class CloudinaryImageDeleter implements ImageDeleter {
  async delete(imageUrl: string): Promise<void> {
    const asset = readCloudinaryImageAsset(imageUrl);
    if (!asset) {
      throw new Error('Invalid Cloudinary URL: cannot extract publicId');
    }
    if (!asset.direct || asset.cloud !== cloudinary.v2.config().cloud_name) return;

    const result = await cloudinary.v2.uploader.destroy(asset.publicId, { invalidate: true });

    if (result.result !== 'ok' && result.result !== 'not found') {
      throw new Error('ImageDeleteError');
    }
  }
}
