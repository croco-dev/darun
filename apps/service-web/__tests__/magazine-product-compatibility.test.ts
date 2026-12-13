import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import { magazineProductSchemaCompatibility } from '@darun/magazines-shell/schema-compatibility';
import {
  EditMagazineOnAdminEditorDocument,
  MagazineBySlugOnInfoSectionDocument,
  MagazineOnAdminEditorDocument,
  MagazineOnMarkdownDocument,
} from '@darun/provider-graphql';
import { describe, expect, it, vi } from 'vitest';

const magazine = {
  __typename: 'Magazine',
  id: 'article-id',
  revision: 1,
  slug: 'article',
  title: 'An existing article',
  summary: null,
  content: '<p>Keep this text.</p>',
  backgroundImageUrl: '',
  publishedAt: null,
  updatedAt: null,
  author: null,
};

function fixture(fields: string | string[], result: object, mediaType = 'application/json') {
  const fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (typeof init?.body !== 'string') throw new Error('Expected a JSON request body');
    const operation = JSON.parse(init.body);
    if (operation.variables?.input?.productIds !== undefined) {
      return new Response(JSON.stringify({ errors: [{ message: 'Unknown field productIds on EditMagazineInput' }] }), {
        status: 400,
        headers: { 'Content-Type': mediaType },
      });
    }
    const errors = [fields]
      .flat()
      .filter(field => String(operation.query).includes(field))
      .map(field => ({
        message: `Cannot query field "${field}" on type "Magazine".`,
        extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
      }));
    return errors.length
      ? new Response(JSON.stringify({ errors }), { status: 400, headers: { 'Content-Type': mediaType } })
      : Response.json({ data: result });
  });
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: magazineProductSchemaCompatibility.concat(new HttpLink({ uri: 'http://127.0.0.1/graphql', fetch })),
  });
  return { client, fetch };
}

describe('magazine references against an API from before the schema change', () => {
  it('keeps articles readable and hides citation editing when the API lacks citations', async () => {
    const page = fixture('citations', { magazineBySlug: { ...magazine, featuredProducts: [] } });
    const editor = fixture('citations', {
      tempMagazineBySlug: { ...magazine, prerequisites: [], adminProductReferences: [], seriesSettings: null },
    });
    try {
      const variables = { slug: 'article' };
      const article = await page.client.query({ query: MagazineBySlugOnInfoSectionDocument, variables });
      const draft = await editor.client.query({ query: MagazineOnAdminEditorDocument, variables });
      expect(article.data?.magazineBySlug).toMatchObject({ content: magazine.content, citations: [] });
      expect(draft.data?.tempMagazineBySlug).toMatchObject({ content: magazine.content, citations: null });
      expect(page.fetch).toHaveBeenCalledTimes(2);
      expect(editor.fetch).toHaveBeenCalledTimes(2);
    } finally {
      page.client.stop();
      editor.client.stop();
    }
  });

  it.each(['application/json', 'application/graphql-response+json'])(
    'keeps the public article and Markdown readable over %s',
    async mediaType => {
      const { client, fetch } = fixture('featuredProducts', { magazineBySlug: magazine }, mediaType);
      try {
        const variables = { slug: 'article' };
        const page = await client.query({ query: MagazineBySlugOnInfoSectionDocument, variables });
        const markdown = await client.query({ query: MagazineOnMarkdownDocument, variables, fetchPolicy: 'no-cache' });
        expect(page.data?.magazineBySlug).toMatchObject({ content: magazine.content, featuredProducts: [] });
        expect(markdown.data?.magazineBySlug).toMatchObject({ content: magazine.content, featuredProducts: [] });
        expect(fetch).toHaveBeenCalledTimes(4);
      } finally {
        client.stop();
      }
    }
  );

  it('signals an unavailable picker and retains the original edit input', async () => {
    const query = fixture(['adminProductReferences', 'seriesSettings'], { tempMagazineBySlug: magazine });
    const edit = fixture('adminProductReferences', { editMagazine: { magazine } });
    try {
      const variables = { slug: 'article' };
      const input = { expectedRevision: 0, title: magazine.title };
      const read = await query.client.query({ query: MagazineOnAdminEditorDocument, variables });
      expect(read.data?.tempMagazineBySlug).toMatchObject({ adminProductReferences: null, seriesSettings: null });
      expect(query.fetch).toHaveBeenCalledTimes(2);
      const save = await edit.client.mutate({
        mutation: EditMagazineOnAdminEditorDocument,
        variables: { ...variables, input },
      });
      expect(save.data?.editMagazine.magazine).toMatchObject({ title: magazine.title, revision: magazine.revision });
      expect(edit.fetch).toHaveBeenCalledTimes(1);
      const body = edit.fetch.mock.calls[0][1]?.body;
      if (typeof body !== 'string') throw new Error('Expected a JSON request body');
      const sent = JSON.parse(body);
      expect(sent.variables).toEqual({ ...variables, input });
    } finally {
      query.client.stop();
      edit.client.stop();
    }
  });

  it('does not replay an explicit reference removal to an older API', async () => {
    const { client, fetch } = fixture('adminProductReferences', { editMagazine: { magazine } });
    try {
      await expect(
        client.mutate({
          mutation: EditMagazineOnAdminEditorDocument,
          variables: { slug: 'article', input: { expectedRevision: 0, productIds: [] } },
        })
      ).rejects.toThrow();
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally {
      client.stop();
    }
  });
});
