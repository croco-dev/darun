import { Token } from 'typedi';
import { Magazine } from '../entities/Magazine';
import type { MagazineReading } from './MagazineReading';
import type { PublishedMagazineCursor, PublishedMagazinePage } from './PublishedMagazinePage';

export type AdminMagazineStatus = 'DRAFT' | 'PUBLISHED';
export type AdminMagazinePosition = { readonly at: string; readonly id: string };
export type AdminMagazinePageQuery = {
  readonly first: number;
  readonly after?: AdminMagazinePosition;
  readonly query?: string;
  readonly status?: AdminMagazineStatus;
  readonly includeContent: boolean;
};
export type AdminMagazinePage = {
  readonly items: readonly { readonly node: Magazine; readonly position: AdminMagazinePosition }[];
  readonly hasNextPage: boolean;
  readonly totalCount: number;
};

export type PrerequisiteInput = { concept: string; slug: string; articleId?: string | null };
export type PrerequisiteArticle = PrerequisiteInput & { title: string; articleId: string };
export type CitationInput = { title: string; url: string };
export type Citation = CitationInput & { relatedArticles: { slug: string; title: string }[] };
export interface MagazineRepository {
  findCitations(ids: readonly string[]): Promise<Citation[][]>;
  findPrerequisites(ids: readonly string[]): Promise<PrerequisiteArticle[][]>;
  publishById(id: string, expectedRevision: number): Promise<Magazine>;
  findPublishedOneBySlug(slug: string): Promise<Magazine | null>;
  findPublishedOneById(id: string): Promise<Magazine | null>;
  findOneById(id: string): Promise<Magazine | null>;
  findRevisionById(id: string): Promise<number | undefined>;
  findOneBySlug(slug: string): Promise<Magazine | null>;
  findAllWithPagination(
    page: number,
    limit: number,
    includeContent?: boolean
  ): Promise<{ data: Magazine[]; total: number }>;
  findAdminPage(query: AdminMagazinePageQuery): Promise<AdminMagazinePage>;
  findPublishedPage(
    first: number,
    after?: PublishedMagazineCursor,
    featuredProductId?: string,
    authorId?: string,
    changedOnly?: boolean,
    titleQuery?: string,
    usageOnly?: boolean
  ): Promise<PublishedMagazinePage>;
  findPublishedReading(slug: string): Promise<MagazineReading | null>;
  findPublishedContentsByIds(ids: readonly string[]): Promise<(string | null)[]>;
  insert(values: Magazine): Promise<Magazine | null>;
  updateById(
    id: string,
    modifier: (magazine: Magazine) => Magazine,
    expectedRevision: number,
    productIds?: readonly string[],
    prerequisites?: readonly PrerequisiteInput[],
    citations?: readonly CitationInput[]
  ): Promise<Magazine>;
}

export const MagazineRepositoryToken = new Token<MagazineRepository>('MagazineRepository');
