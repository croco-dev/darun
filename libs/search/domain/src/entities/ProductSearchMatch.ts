export enum ProductSearchMatchField {
  NAME = 'NAME',
  PREVIOUS_NAME = 'PREVIOUS_NAME',
  SUMMARY = 'SUMMARY',
  DESCRIPTION = 'DESCRIPTION',
  TAG = 'TAG',
  CATEGORY = 'CATEGORY',
}

export type ProductSearchMatch = {
  field: ProductSearchMatchField;
  excerpt: string;
  sourceText: string;
};
