export type AlternativeProductDescription = {
  reasonKo: string | null;
  differenceKo: string | null;
  reasonEn: string | null;
  differenceEn: string | null;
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
