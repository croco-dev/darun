import type { ProductSearchMatch } from './ProductSearchMatch';

export class SearchableProduct {
  public searchMatch?: ProductSearchMatch;
  public id: string;
  public slug: string;
  public name: string;
  public summary: string;
  public description?: string;
  public previousNames: string[] = [];
  public tags: string[] = [];
  public category: string = '';
  public categoryText: string[] = [];
  public searchScore?: number;
  public votes?: number;
  public createdAt?: Date;
  public publishedAt?: Date;
  public sourceRevision?: string;
  public visibilityPaused?: boolean;

  constructor({
    id,
    slug,
    name,
    summary,
    description,
    previousNames = [],
    tags = [],
    category = '',
    categoryText = [],
    searchScore,
    votes,
    createdAt,
    publishedAt,
    sourceRevision,
    visibilityPaused,
  }: {
    id?: string;
    slug: string;
    name: string;
    summary: string;
    description?: string;
    previousNames?: string[];
    tags?: string[];
    category?: string;
    categoryText?: string[];
    searchScore?: number;
    votes?: number;
    createdAt?: Date;
    publishedAt?: Date;
    sourceRevision?: string;
    visibilityPaused?: boolean;
  }) {
    this.slug = slug;
    this.name = name;
    this.summary = summary;
    this.description = description;
    this.previousNames = previousNames;
    this.tags = tags;
    this.category = category;
    this.categoryText = categoryText;
    this.searchScore = searchScore;
    this.votes = votes;
    this.createdAt = createdAt;
    this.publishedAt = publishedAt;
    this.sourceRevision = sourceRevision;
    this.visibilityPaused = visibilityPaused;

    if (id) {
      this.id = id;
    }
  }
}
