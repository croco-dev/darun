// The subset of apps/service-web/messages that the product components in these tests read.
export const testMessages = {
  ko: {
    ProductDetail: {
      rank: '{rank}위',
      voteCount: {
        label: '추천 {count, number}',
        unknown: '추천 수 알 수 없음',
        failed: '추천 수를 불러오지 못했습니다.',
        retry: '추천 수 다시 조회',
        retrying: '추천 수 불러오는 중…',
      },
    },
  },
  en: {
    ProductDetail: {
      rank: 'Rank {rank}',
      voteCount: {
        label: '{count, plural, one {# upvote} other {# upvotes}}',
        unknown: 'Upvote count unknown',
        failed: 'Upvote count unavailable.',
        retry: 'Retry upvote count',
        retrying: 'Loading upvotes…',
      },
    },
  },
} as const;
