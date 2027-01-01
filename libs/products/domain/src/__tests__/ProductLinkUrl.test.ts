import { mockedMethods } from '@darun/utils-vitest-config/testing';
import { describe, expect, it, vi } from 'vitest';
import { ProductLink } from '../entities/ProductLink';
import { isKoreanOnlyLinkUrl } from '../link/ProductLinkUrl';
import type { ProductLinkRepository } from '../repositories/ProductLinkRepository';
import { AddProductLink } from '../usecases/AddProductLink';
import { UpdateProductLink } from '../usecases/UpdateProductLink';

const values = {
  productId: 'product-1',
  title: '공식 사이트',
  link: 'https://example.com/path%2Fpart?q=%ED%95%9C%EA%B8%80&a=1&a=2#section',
  displayLink: 'example.com',
  iconUrl: 'https://example.com/icon.svg',
};

function repository(): ProductLinkRepository {
  return { insert: vi.fn(), updateById: vi.fn(), findManyByProductId: vi.fn(), findPublicActionLinks: vi.fn() };
}

describe('상품 링크 URL 쓰기', () => {
  it.each(['http://', 'https://', 'ftp://example.com', 'javascript:alert(1)', '/relative', ''])(
    '잘못된 주소 %s는 저장소 호출 전에 거절한다',
    async link => {
      const repo = repository();
      await expect(new AddProductLink(repo).execute({ ...values, link })).rejects.toMatchObject({
        code: 'product/invalid-args',
      });
      await expect(
        new UpdateProductLink(repo).execute({
          linkId: 'link-1',
          productId: values.productId,
          link,
        })
      ).rejects.toMatchObject({ code: 'product/invalid-args' });
      expect(mockedMethods(repo).insert).not.toHaveBeenCalled();
      expect(mockedMethods(repo).updateById).not.toHaveBeenCalled();
    }
  );

  it('잘못된 주소로 entity를 수정하면 다른 필드와 기존 주소도 보존한다', () => {
    const entity = new ProductLink(values);
    expect(() => entity.update({ title: '변경 이름', link: 'https://' })).toThrow(
      expect.objectContaining({ code: 'product/invalid-args' })
    );
    expect(entity.title).toBe(values.title);
    expect(entity.link).toBe(values.link);
  });

  it.each([values.link, 'http://example.com:8080/a?x=hello%20world#끝', 'HTTPS://EXAMPLE.COM/Case'])(
    '정상 주소 %s의 원문을 그대로 저장한다',
    async link => {
      const repo = repository();
      await new AddProductLink(repo).execute({ ...values, link });
      expect(mockedMethods(repo).insert).toHaveBeenCalledWith(expect.objectContaining({ link }));
      const entity = new ProductLink(values);
      mockedMethods(repo).updateById.mockImplementation(async (_id, _productId, modifier) => modifier(entity));
      await new UpdateProductLink(repo).execute({
        linkId: 'link-1',
        productId: values.productId,
        link,
      });
      expect(entity.link).toBe(link);
    }
  );

  it('기존 규칙 밖 주소를 읽고 주소를 생략한 다른 필드 수정도 허용한다', async () => {
    const entity = new ProductLink({ ...values, link: 'legacy-link' });
    const repo = repository();
    mockedMethods(repo).updateById.mockImplementation(async (_id, _productId, modifier) => modifier(entity));
    await new UpdateProductLink(repo).execute({
      linkId: 'link-1',
      productId: values.productId,
      title: '변경 이름',
    });
    expect(entity.title).toBe('변경 이름');
    expect(entity.link).toBe('legacy-link');
  });
});

describe('상품 링크 길이', () => {
  const longest = {
    title: '이'.repeat(255),
    link: `https://example.com/${'가'.repeat(235)}`,
    displayLink: '😀'.repeat(100),
  };

  it.each([
    ['title', '이름은 255자까지 입력할 수 있습니다. 지금은 256자입니다.'],
    ['link', '링크는 255자까지 입력할 수 있습니다. 지금은 256자입니다.'],
    ['displayLink', '표시 링크는 100자까지 입력할 수 있습니다. 지금은 101자입니다.'],
  ] as const)('저장 한도를 넘은 %s는 어느 값이 긴지 알리고 저장소 호출 전에 거절한다', async (field, message) => {
    const repo = repository();
    const changed = { [field]: `${longest[field]}a` };
    const rejected = { code: 'product/invalid-args', message };
    await expect(new AddProductLink(repo).execute({ ...values, ...changed })).rejects.toMatchObject(rejected);
    await expect(
      new UpdateProductLink(repo).execute({ linkId: 'link-1', productId: values.productId, ...changed })
    ).rejects.toMatchObject(rejected);
    expect(mockedMethods(repo).insert).not.toHaveBeenCalled();
    expect(mockedMethods(repo).updateById).not.toHaveBeenCalled();
  });

  it('저장 한도와 같은 길이는 추가하고 수정한다', async () => {
    const repo = repository();
    const entity = new ProductLink(values);
    mockedMethods(repo).updateById.mockImplementation(async (_id, _productId, modifier) => modifier(entity));
    await new AddProductLink(repo).execute({ ...values, ...longest });
    await new UpdateProductLink(repo).execute({ linkId: 'link-1', productId: values.productId, ...longest });
    expect(mockedMethods(repo).insert).toHaveBeenCalledWith(expect.objectContaining(longest));
    expect(entity).toMatchObject(longest);
  });
});

describe('한국어로 고정된 주소', () => {
  it.each([
    'https://slack.com/intl/ko-kr/',
    'https://slack.com/intl/ko-kr',
    'https://www.deepl.com/ko/translator',
    'https://www.capcut.com/ko-kr/',
    'https://tinder.com/ko?utm=1#top',
    'https://example.com/KO_KR/pricing',
  ])('%s', link => expect(isKoreanOnlyLinkUrl(link)).toBe(true));

  it.each([
    'https://slack.com/',
    'https://www.notion.com/product',
    'https://example.com/korea',
    'https://example.com/kokoro/ko-op',
    'https://ko.example.com/',
    'https://example.com/?lang=ko#/ko',
    'https://example.com/en/',
    '/ko',
    '',
  ])('고정되지 않은 주소: %s', link => expect(isKoreanOnlyLinkUrl(link)).toBe(false));
});
