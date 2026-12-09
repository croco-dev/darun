export enum ProductSearchMatchField {
  NAME = 'NAME',
  SUMMARY = 'SUMMARY',
  DESCRIPTION = 'DESCRIPTION',
  TAG = 'TAG',
  CATEGORY = 'CATEGORY',
}

export type ProductSearchMatch = {
  field: ProductSearchMatchField;
  excerpt: string;
  sourceRevision: string;
};
