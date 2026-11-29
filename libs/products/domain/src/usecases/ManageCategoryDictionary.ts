import { Inject, Service } from 'typedi';
import { Category } from '../entities/Category';
import { categorySlugAlreadyExists, productInvalidArgs } from '../errors/productError';
import { CategoryRepositoryToken, type CategoryRepository } from '../repositories/CategoryRepository';

type Labels = { labelKo: string; labelEn: string };

function normalizeLabel(label: string): string {
  const value = label.trim();
  if (!value || Array.from(value).length > 100 || /\p{Cc}/u.test(value)) {
    throw productInvalidArgs('한국어와 영어 이름을 각각 한 줄로 100자 이내 입력해 주세요.');
  }
  return value;
}

@Service()
export class ManageCategoryDictionary {
  constructor(@Inject(CategoryRepositoryToken) private readonly repository: CategoryRepository) {}

  list() {
    return this.repository.listWithProductCounts();
  }

  async create({ slug, labelKo, labelEn }: Labels & { slug: string }): Promise<Category> {
    const normalizedSlug = slug.trim();
    if (normalizedSlug.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedSlug)) {
      throw productInvalidArgs('주소는 소문자, 숫자, 단어 사이의 하이픈으로 100자 이내 입력해 주세요.');
    }
    const category = await this.repository.insert(
      new Category({ slug: normalizedSlug, labelKo: normalizeLabel(labelKo), labelEn: normalizeLabel(labelEn) })
    );
    if (!category) throw categorySlugAlreadyExists();
    return category;
  }

  rename({ id, expectedVersion, labelKo, labelEn }: Labels & { id: string; expectedVersion: number }) {
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw productInvalidArgs('현재 카테고리를 다시 불러와 주세요.');
    }
    const labels = { labelKo: normalizeLabel(labelKo), labelEn: normalizeLabel(labelEn) };
    return this.repository.updateById(id, category => new Category({ ...category, ...labels }), expectedVersion);
  }
}
