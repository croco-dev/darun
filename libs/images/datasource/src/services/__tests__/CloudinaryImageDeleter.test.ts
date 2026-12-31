import cloudinary from 'cloudinary';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('cloudinary', () => ({
  default: {
    v2: {
      config: () => ({ cloud_name: 'demo' }),
      uploader: {
        destroy: vi.fn(),
      },
    },
  },
}));

import { CloudinaryImageDeleter } from '../CloudinaryImageDeleter';

const validUrl = 'https://res.cloudinary.com/demo/image/upload/v1234/products/shoe.jpg';
const invalidUrl = 'https://example.com/image.jpg';

describe('CloudinaryImageDeleter', () => {
  let deleter: CloudinaryImageDeleter;
  const mockDestroy = cloudinary.v2.uploader.destroy as ReturnType<typeof vi.fn>;

  beforeEach(() => {
    deleter = new CloudinaryImageDeleter();
    mockDestroy.mockReset();
  });

  describe('delete', () => {
    it('성공 시 아무것도 throw하지 않는다', async () => {
      mockDestroy.mockResolvedValue({ result: 'ok' });

      await expect(deleter.delete(validUrl)).resolves.toBeUndefined();
      expect(mockDestroy).toHaveBeenCalledWith('products/shoe', { invalidate: true });
    });

    it('이미지를 지울 때 CDN에 남은 사본도 비우도록 요청한다', async () => {
      mockDestroy.mockResolvedValue({ result: 'ok' });
      await deleter.delete(validUrl);
      expect(mockDestroy).toHaveBeenCalledExactlyOnceWith('products/shoe', { invalidate: true });
    });

    it("result가 'not found'면 성공으로 처리한다", async () => {
      mockDestroy.mockResolvedValue({ result: 'not found' });

      await expect(deleter.delete(validUrl)).resolves.toBeUndefined();
      expect(mockDestroy).toHaveBeenCalledWith('products/shoe', { invalidate: true });
    });

    it("result가 'ok'가 아닌 다른 값이면 ImageDeleteError를 throw한다", async () => {
      mockDestroy.mockResolvedValue({ result: 'error' });

      await expect(deleter.delete(validUrl)).rejects.toThrow('ImageDeleteError');
    });

    it('Cloudinary가 reject하면 에러를 전파한다', async () => {
      mockDestroy.mockRejectedValue(new Error('Network error'));

      await expect(deleter.delete(validUrl)).rejects.toThrow('Network error');
    });

    it('유효하지 않은 URL이면 Invalid URL 에러를 throw한다', async () => {
      await expect(deleter.delete(invalidUrl)).rejects.toThrow('Invalid Cloudinary URL: cannot extract publicId');
      expect(mockDestroy).not.toHaveBeenCalled();
    });

    it('version prefix가 없는 URL도 처리한다', async () => {
      const urlWithoutVersion = 'https://res.cloudinary.com/demo/image/upload/products/shoe.jpg';
      mockDestroy.mockResolvedValue({ result: 'ok' });

      await expect(deleter.delete(urlWithoutVersion)).resolves.toBeUndefined();
      expect(mockDestroy).toHaveBeenCalledWith('products/shoe', { invalidate: true });
    });

    it('같은 public ID라도 다른 Cloudinary 계정의 URL은 삭제하지 않는다', async () => {
      const foreign = validUrl.replace('/demo/', '/foreign/');
      await expect(deleter.delete(foreign)).resolves.toBeUndefined();
      expect(mockDestroy).not.toHaveBeenCalled();
    });

    it('public ID 중간에 있는 버전 숫자 모양의 폴더를 보존한다', async () => {
      mockDestroy.mockResolvedValue({ result: 'ok' });
      await deleter.delete('https://res.cloudinary.com/demo/image/upload/products/v2/shoe.jpg');
      expect(mockDestroy).toHaveBeenCalledExactlyOnceWith('products/v2/shoe', { invalidate: true });
    });

    it.each(['', '.png'])('전송 포맷 %j 유무와 관계없이 확장자가 포함된 public ID를 보존한다', async format => {
      mockDestroy.mockResolvedValue({ result: 'ok' });
      await deleter.delete(`https://res.cloudinary.com/demo/image/upload/v1234/products/checkout.png-a1b2c3${format}`);
      expect(mockDestroy).toHaveBeenCalledExactlyOnceWith('products/checkout.png-a1b2c3', { invalidate: true });
    });

    it.each([
      validUrl.replace('/v1234/', '/w_200/v1234/'),
      validUrl.replace('/image/upload/', '/'),
      validUrl.replace('/image/upload/', '/images/').replace('/shoe.jpg', '/shoe/alias.jpg'),
    ])('원본 주소가 아닌 URL로 자산을 삭제하지 않는다', async alias => {
      await expect(deleter.delete(alias)).resolves.toBeUndefined();
      expect(mockDestroy).not.toHaveBeenCalled();
    });
  });
});
