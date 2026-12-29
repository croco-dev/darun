import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { ProductResearchReviewService } from '../../../../libs/products/service/src/ProductResearchReviewService';

// Validate research input with the production service; keep fixture persistence in memory.
const review = new ProductResearchReviewService().validateReviewedInput({
  researchJobId: 'logo-job',
  name: 'External Logo',
  slug: 'external-logo',
  summary: '외부 로고 표시 fixture',
  logoUrl: 'http://127.0.0.1:16480/logo.png',
  officialUrl: 'https://example.org/',
  officialUrlConfirmed: true,
  categoryIds: [],
  features: [],
  tags: [],
});
const product = {
  ...review,
  __typename: 'Product',
  id: 'logo-product',
  description: '<p>외부 로고 검증</p>',
  screenshots: [],
  features: [],
  links: [],
  alternatives: [],
  alternativeDetails: [],
  migrationAlternatives: [],
  hasAlternatives: false,
  ownedCompany: null,
  voteCount: 0,
};
const cloudinaryProduct = {
  ...product,
  id: 'cloudinary-product',
  slug: 'cloudinary-logo',
  name: 'Cloudinary Logo',
  logoUrl: 'https://res.cloudinary.com/demo/image/upload/logo.png',
};
const brokenLogoProduct = {
  ...product,
  id: 'broken-product',
  slug: 'broken-logo',
  name: 'Broken Logo',
  logoUrl: 'https://res.cloudinary.com/demo/image/upload/broken-logo.png',
};
const png = readFileSync(new URL('../../public/images/favicon-32x32.png', import.meta.url));
const job = {
  __typename: 'ProductResearchJob',
  id: 'logo-job',
  status: 'completed',
  errorCode: null,
  errorMessage: null,
  canReuseSearch: false,
  officialUrl: review.officialUrl,
  materializedProductId: null,
  result: {
    originalUrl: review.officialUrl,
    promptVersion: 'research-v2',
    name: { value: review.name, anchors: [], evidenceType: 'OFFICIAL' },
    suggestedSlug: review.slug,
    summary: { value: review.summary, anchors: [], evidenceType: 'OFFICIAL' },
    features: [],
    heldFeatures: null,
    tags: [],
    warnings: [],
    sources: [],
    companyCandidate: null,
    alternativeCandidates: [],
    categoryCandidates: [],
  },
};
createServer(async (request, response) => {
  if (request.url?.split('?')[0] === '/monitoring') {
    // Answering before the whole report has arrived can reset the connection of a large one.
    request.resume().on('end', () => response.writeHead(200, { 'Content-Type': 'application/json' }).end('{}'));
    return;
  }
  const origin = request.headers.origin;
  if (origin === 'http://localhost:16481' || origin === 'http://localhost:16482') {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  response.setHeader('Access-Control-Allow-Headers', 'content-type,authorization');
  if (request.method === 'OPTIONS') return response.writeHead(204).end();
  if (request.url?.split('?')[0] === '/logo.png') {
    return response.writeHead(200, { 'Content-Type': 'image/png' }).end(png);
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
  const respond = (operation: { operationName?: string; variables?: { slug?: string } }) => {
    if (operation.operationName === 'ExistingProductCandidates') {
      return { data: { existingProductCandidates: { items: [], hasMore: false } } };
    }
    if (operation.operationName === 'CompanionProductsOnProductDetail') {
      return { data: { companionProducts: [] } };
    }
    if (operation.operationName === 'ProductRelatedMagazines') {
      return {
        data: { publishedMagazines: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } } },
      };
    }
    if (operation.operationName === 'AdminProductsOnProductListTable') {
      const refreshedProduct =
        request.url === '/graphql?refreshed-logos=1'
          ? {
              ...brokenLogoProduct,
              logoUrl: `${product.logoUrl}?replacement=1`,
            }
          : brokenLogoProduct;
      return {
        data: {
          adminProducts: {
            edges: [product, cloudinaryProduct, refreshedProduct].map(node => ({
              node: { ...node, publishedAt: '2026-01-01T00:00:00.000Z', updatedAt: null },
            })),
            pageInfo: { endCursor: null, hasNextPage: false },
            totalCount: 3,
          },
        },
      };
    }
    return {
      data: {
        productBySlug: operation.variables?.slug === 'cloudinary-logo' ? cloudinaryProduct : product,
        product1: product,
        product2: cloudinaryProduct,
        rankedProducts: [product, cloudinaryProduct],
        recentProducts: [product, cloudinaryProduct],
        productsCount: 2,
        searchProducts: [],
        productSearchResults: [],
        categories: [],
        publicProductCategories: [],
        productResearchJob: job,
      },
    };
  };
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(Array.isArray(body) ? body.map(respond) : respond(body)));
}).listen(16480, '127.0.0.1');
