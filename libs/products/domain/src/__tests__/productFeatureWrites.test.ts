import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { ProductFeature } from '../entities/ProductFeature';
import type { ProductFeatureRepository } from '../repositories/ProductFeatureRepository';
import { CreateProductFeature } from '../usecases/CreateProductFeature';
import { UpdateProductFeature } from '../usecases/UpdateProductFeature';

const name = '검색'.repeat(49) + '🔎찾';
const summary = '🚀'.repeat(253) + 'e\u0301';
const emoji = '👩‍💻'.repeat(10);
const fields = { name, summary, emoji, productId: 'product-id' };

function fixture() {
  const feature = new ProductFeature({ ...fields, id: 'feature-id' });
  const repository = {
    insert: vi.fn<ProductFeatureRepository['insert']>(async feature => feature),
    updateById: vi.fn<ProductFeatureRepository['updateById']>(async (_, modify) => modify(feature)),
    findOneById: vi.fn(),
    findManyByProductId: vi.fn(),
  } satisfies ProductFeatureRepository;
  const create = new CreateProductFeature(repository);
  const update = new UpdateProductFeature(repository);
  return { repository, create, update, feature };
}

describe('기능 이름·요약·이모지 저장 한도', () => {
  it('생성과 수정에서 한글과 보조 평면 문자를 포함한 최대 길이를 그대로 저장한다', async () => {
    const { create, update, repository, feature } = fixture();
    const created = await create.execute(fields);
    expect(Array.from(emoji)).toHaveLength(30);
    expect(created).toMatchObject({ name, summary, emoji });
    expect(repository.insert).toHaveBeenCalledOnce();
    feature.update({ name: '기존 이름', summary: '기존 요약', emoji: '🔎' });
    expect(await update.execute({ featureId: feature.id, name, summary, emoji })).toMatchObject({
      name,
      summary,
      emoji,
    });
  });

  it.each([
    ['name', name + '가', 'product-feature/name-too-long'],
    ['summary', summary + '나', 'product-feature/summary-too-long'],
    ['emoji', emoji + '🔎', 'product-feature/emoji-too-long'],
  ])('생성과 수정에서 %s 길이가 한도를 한 글자 초과하면 저장 전에 거절한다', async (field, value, code) => {
    const { create, update, repository, feature } = fixture();
    await expect(create.execute({ ...fields, [field]: value })).rejects.toMatchObject({ code });
    await expect(update.execute({ featureId: feature.id, [field]: value })).rejects.toMatchObject({ code });
    expect(repository.insert).not.toHaveBeenCalled();
    expect(repository.updateById).not.toHaveBeenCalled();
  });

  it('요약을 생략하면 유지하고 null 또는 빈 문자열을 명시하면 기존 값을 비운다', async () => {
    const { update, feature } = fixture();
    expect((await update.execute({ featureId: feature.id, emoji: '✅' })).summary).toBe(summary);
    expect((await update.execute({ featureId: feature.id, summary: null })).summary).toBeUndefined();
    await update.execute({ featureId: feature.id, summary: '다른 요약' });
    expect((await update.execute({ featureId: feature.id, summary: '' })).summary).toBe('');
  });
});

describe('기능 복원 요청 재전송', () => {
  it('직전 변경이 같은 복원이면 이전 revision으로 재전송해도 기존 결과를 반환한다', async () => {
    const { update, feature } = fixture();
    feature.revision = 2;
    feature.lastArchiveRevision = 1;
    await expect(
      update.setArchived({ featureId: feature.id, productId: feature.productId, archived: false, expectedRevision: 1 })
    ).resolves.toBe(feature);
  });

  it.each([
    [1, null],
    [3, 1],
  ] as const)(
    '현재 revision이 %s일 때 직전 이름 편집을 복원 재전송으로 처리하지 않는다',
    async (revision, lastArchiveRevision) => {
      const { update, feature } = fixture();
      feature.revision = revision;
      feature.lastArchiveRevision = lastArchiveRevision;
      await expect(
        update.setArchived({
          featureId: feature.id,
          productId: feature.productId,
          archived: false,
          expectedRevision: revision - 1,
        })
      ).rejects.toMatchObject({ code: 'product-feature/changed' });
    }
  );
});
