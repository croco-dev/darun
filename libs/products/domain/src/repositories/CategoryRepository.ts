import { Token } from 'typedi';
import { Category } from '../entities/Category';

export interface CategoryRepository {
  findOneBySlug(slug: string): Promise<Category | null>;
  findOneById(id: string): Promise<Category | null>;
  findAll(options?: { withPublishedProducts?: boolean }): Promise<Category[]>;
  insert(values: Category): Promise<Category | null>;
  listWithProductCounts(): Promise<{ category: Category; productCount: number }[]>;
  updateById(id: string, modifier: (category: Category) => Category, expectedVersion?: number): Promise<Category>;
}

export const CategoryRepositoryToken = new Token<CategoryRepository>('CategoryRepository');
