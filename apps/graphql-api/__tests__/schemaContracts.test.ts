import { buildSchema, execute, isObjectType, validate } from 'graphql';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as consumers from '../../../libs/__generated__/graphql';

const schema = buildSchema(readFileSync(new URL('../schema.graphql', import.meta.url), 'utf8'));
const operations = Object.entries(consumers).filter(([name]) => name.endsWith('Document'));

describe('stored SDL and generated consumer contracts', () => {
  it.each([
    'Product',
    'Link',
    'Company',
    'Magazine',
    'Author',
    'Feature',
    'FeatureScreenshot',
    'Category',
    'Tag',
    'Screenshot',
    'VisualFlow',
    'VisualFlowStep',
    'VisualScreenshot',
    'PageInfo',
    'ProductResearchJob',
    'ProductDescriptionJob',
    'TranslationJob',
  ])('exposes %s as the canonical public object name', name => {
    expect(isObjectType(schema.getType(name))).toBe(true);
  });

  it('includes the manual creation, publishing, and image signing consumers', () => {
    expect(operations.map(([name]) => name)).toEqual(
      expect.arrayContaining([
        'CreateProductOnNewProductFormDocument',
        'PublishProductOnPublishProductButtonDocument',
        'SignImageUploadDocument',
      ])
    );
  });

  it('관리자 매거진 목록 응답에서 본문을 생략하고 편집 응답에 본문을 반환한다', async () => {
    const magazine = {
      id: 'magazine-id',
      revision: 1,
      slug: 'sample-magazine',
      title: 'Sample magazine',
      summary: 'Sample summary',
      content: '<p>Magazine body</p>',
      backgroundImageUrl: '',
      updatedAt: new Date('2026-10-23T12:00:00Z'),
    };
    const list = await execute({
      schema,
      document: consumers.AdminMagazinesOnMagazinesListDocument,
      variableValues: { first: 50 },
      rootValue: {
        adminMagazines: {
          totalCount: 1,
          edges: [{ cursor: 'cursor', node: magazine }],
          pageInfo: { hasNextPage: false, hasPreviousPage: false, endCursor: 'cursor' },
        },
      },
    });
    const editor = await execute({
      schema,
      document: consumers.MagazineOnAdminEditorDocument,
      variableValues: { slug: magazine.slug },
      rootValue: { tempMagazineBySlug: magazine },
    });

    expect(list.errors).toBeUndefined();
    expect(list.data?.adminMagazines).toMatchObject({
      totalCount: 1,
      edges: [{ node: { id: magazine.id, summary: magazine.summary } }],
    });
    expect(list.data?.adminMagazines).not.toHaveProperty(['edges', '0', 'node', 'content']);
    expect(editor.errors).toBeUndefined();
    expect(editor.data?.tempMagazineBySlug).toMatchObject({ content: magazine.content });
  });

  it.each(operations)('validates %s including its object and fragment references', (_name, document) => {
    expect(validate(schema, document).map(error => error.toString())).toEqual([]);
  });
});
