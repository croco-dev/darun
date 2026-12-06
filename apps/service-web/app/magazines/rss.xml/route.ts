import { graphql } from '../../../../../libs/__generated__/gql';
import { MAGAZINE_FEED_TYPE, serializeMagazineFeed } from '../../../lib/magazines/rss';
import { getClient } from '../../getServerClient';

const publishedMagazinesQuery = graphql(`
  query PublishedMagazinesForRss($first: Int!) {
    publishedMagazines(first: $first) {
      edges {
        node {
          id
          slug
          title
          summary
          publishedAt
        }
      }
    }
  }
`);

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { data } = await getClient({ static: true }).query({
      query: publishedMagazinesQuery,
      variables: { first: 24 },
      fetchPolicy: 'no-cache',
    });
    if (!data?.publishedMagazines) throw new Error('Missing published magazines');

    const body = serializeMagazineFeed(data.publishedMagazines.edges.map(({ node }) => node));
    return new Response(body, {
      headers: {
        'Content-Type': `${MAGAZINE_FEED_TYPE}; charset=utf-8`,
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new Response('Magazine feed temporarily unavailable', {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
