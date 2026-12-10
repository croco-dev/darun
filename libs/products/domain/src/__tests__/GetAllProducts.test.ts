import { mockedMethods } from '@darun/utils-vitest-config/testing';
import { describe, expect, it, vi } from 'vitest';
import type { ProductRepository } from '../repositories/ProductRepository';
import { GetAllProducts } from '../usecases/GetAllProducts';
import { createMockRepository } from './productRepositoryMock';

function repository(): ProductRepository {
  return {
    ...createMockRepository(),
    findAllByBeforeIdAndLimit: vi.fn().mockResolvedValue([]),
    findAllByAfterIdAndLimit: vi.fn().mockResolvedValue([]),
    findAdminPage: vi.fn(),
    countAll: vi.fn().mockResolvedValue(42),
  };
}

describe('GetAllProducts', () => {
  it('reads only the requested page and total, without priming individual products', async () => {
    const repo = repository();
    const result = await new GetAllProducts(repo).execute({ limit: 30, cursor: { id: 'cursor' } });
    expect(mockedMethods(repo).findAllByAfterIdAndLimit).toHaveBeenCalledWith(31, 'cursor', undefined);
    expect(mockedMethods(repo).findOneById).not.toHaveBeenCalled();
    expect(result).toEqual({ products: [], total: 42 });
  });
  it('preserves reverse pagination arguments', async () => {
    const repo = repository();
    await new GetAllProducts(repo).execute({ limit: 10, cursor: { id: 'cursor' }, type: 'before' });
    expect(mockedMethods(repo).findAllByBeforeIdAndLimit).toHaveBeenCalledWith(11, 'cursor', undefined);
    expect(mockedMethods(repo).findAllByAfterIdAndLimit).not.toHaveBeenCalled();
  });
});
