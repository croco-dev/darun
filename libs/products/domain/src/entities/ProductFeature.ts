export class ProductFeature {
  public id: string;
  public name: string;
  public summary?: string;
  public emoji: string;
  public productId: string;
  public revision: number;
  public lastArchiveRevision: number | null;
  public archivedAt: Date | null;
  public archiveNote: string | null;

  constructor({
    id,
    name,
    summary,
    emoji,
    productId,
    revision = 0,
    lastArchiveRevision = null,
    archivedAt = null,
    archiveNote = null,
  }: {
    id?: string;
    name: string;
    summary?: string;
    emoji: string;
    productId: string;
    revision?: number;
    lastArchiveRevision?: number | null;
    archivedAt?: Date | null;
    archiveNote?: string | null;
  }) {
    this.name = name;
    this.summary = summary;
    this.emoji = emoji;
    this.productId = productId;
    this.revision = revision;
    this.lastArchiveRevision = lastArchiveRevision;
    this.archivedAt = archivedAt;
    this.archiveNote = archiveNote;

    if (id) {
      this.id = id;
    }
  }

  public update({ name, summary, emoji }: { name?: string; summary?: string | null; emoji?: string }) {
    if (name !== undefined) {
      this.name = name;
    }
    if (summary !== undefined) {
      this.summary = summary ?? undefined;
    }
    if (emoji !== undefined) {
      this.emoji = emoji;
    }
  }
}
