import { magazineInvalidArgs } from '../errors/magazineError';
import { isEmptyMagazineBody } from '../fields/magazineBody';
import type { MagazineUsageRecord } from '../fields/magazineUsageRecord';
import { magazineSlugFromTitle } from '../slug/isValidMagazineSlug';

export class Magazine {
  public id: string;
  public revision: number;
  public slug: string;
  public title: string;
  public summary?: string;
  public content?: string;
  public usageRecord: MagazineUsageRecord | null;
  public backgroundImageUrl: string;
  public logoImageUrl?: string;
  public publishedAt?: Date;
  public changeReason?: string | null;
  public changedAt?: Date | null;
  public updatedAt?: Date;
  public authorId: string;
  public seriesName?: string | null;
  public seriesPosition?: number | null;

  constructor({
    id,
    revision = 0,
    slug,
    title,
    summary,
    content,
    usageRecord = null,
    backgroundImageUrl,
    logoImageUrl,
    publishedAt,
    changeReason,
    changedAt,
    updatedAt,
    authorId,
    seriesName = null,
    seriesPosition = null,
  }: {
    id?: string;
    revision?: number;
    slug?: string;
    title: string;
    summary?: string;
    content?: string;
    usageRecord?: MagazineUsageRecord | null;
    backgroundImageUrl: string;
    logoImageUrl?: string;
    publishedAt?: Date;
    changeReason?: string | null;
    changedAt?: Date | null;
    updatedAt?: Date;
    authorId: string;
    seriesName?: string | null;
    seriesPosition?: number | null;
  }) {
    this.revision = revision;
    this.slug = slug ?? magazineSlugFromTitle(title);
    this.title = title;
    this.summary = summary;
    this.content = content;
    this.usageRecord = usageRecord;
    this.backgroundImageUrl = backgroundImageUrl;
    this.logoImageUrl = logoImageUrl;
    this.publishedAt = publishedAt;
    this.changeReason = changeReason;
    this.changedAt = changedAt;
    this.updatedAt = updatedAt;
    this.authorId = authorId;
    this.seriesName = seriesName;
    this.seriesPosition = seriesPosition;

    if (id) {
      this.id = id;
    }
  }

  public publish() {
    if (this.publishedAt) return;
    if (isEmptyMagazineBody(this.content)) throw magazineInvalidArgs('본문이 없는 글은 발행할 수 없습니다.');
    this.publishedAt = new Date();
  }

  update({
    slug,
    title,
    summary,
    content,
    backgroundImageUrl,
    logoImageUrl,
  }: {
    slug?: string;
    title?: string;
    summary?: string;
    content?: string;
    backgroundImageUrl?: string;
    logoImageUrl?: string;
  }) {
    if (slug !== undefined) {
      this.slug = slug;
    }

    if (title !== undefined) {
      this.title = title;
    }

    if (summary !== undefined) {
      this.summary = summary;
    }

    if (content !== undefined) {
      this.content = content;
    }

    if (backgroundImageUrl !== undefined) {
      this.backgroundImageUrl = backgroundImageUrl;
    }

    if (logoImageUrl !== undefined) {
      this.logoImageUrl = logoImageUrl;
    }

    this.updatedAt = new Date();
  }
}
