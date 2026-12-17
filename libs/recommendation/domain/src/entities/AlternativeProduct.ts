export type AlternativeMigration = {
  exportFormat: string;
  importFormat: string;
  omissions: string;
  exportFormatEn?: string | null;
  importFormatEn?: string | null;
  omissionsEn?: string | null;
  sourceUrl: string;
  checkedOn: string;
};

export type AlternativeProductDescription = {
  reasonKo: string | null;
  differenceKo: string | null;
  reasonEn: string | null;
  differenceEn: string | null;
  migration: AlternativeMigration | null;
};

/** migration이 없으면 기존 값을 유지하고, null이면 삭제한다. */
export type AlternativeProductDescriptionUpdate = Omit<AlternativeProductDescription, 'migration'> & {
  migration?: AlternativeMigration | null;
};

export class AlternativeProduct {
  public id: string;
  public productId: string;
  public alternativeProductId: string;
  public description?: AlternativeProductDescription & { version: number };

  constructor({
    id,
    productId,
    alternativeProductId,
    description,
  }: {
    id?: string;
    productId: string;
    alternativeProductId: string;
    description?: AlternativeProduct['description'];
  }) {
    this.productId = productId;
    this.alternativeProductId = alternativeProductId;
    if (description) this.description = description;

    if (id) {
      this.id = id;
    }
  }
}
