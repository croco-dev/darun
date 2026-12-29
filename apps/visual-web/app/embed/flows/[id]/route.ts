import { VisualFlowOnDetailDocument } from '@darun/provider-graphql';
import { mainPathStart } from '../../../../features/flows/stepPath';
import { container } from '../../../serverContainer';

const PREVIEW_STEP_COUNT = 3;

const headers = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' https:; base-uri 'none'; form-action 'none'; frame-ancestors *",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex',
};

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function respond(title: string, body: string, status = 200): Response {
  return new Response(
    `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · 다른 Visual</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #fff; color: #18181b; font: 1rem/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
  main { max-width: 42rem; margin: 0 auto; padding: 1rem; }
  h1 { font-size: 1.125rem; line-height: 1.35; margin: 0; }
  nav { display: flex; flex-wrap: wrap; gap: .5rem; margin: .75rem 0; }
  a { color: #3535a7; text-underline-offset: .2em; }
  nav a { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 .75rem; border: 1px solid #d4d4d8; border-radius: .5rem; }
  nav [aria-current] { background: #ececfc; color: #211b77; border-color: currentColor; font-weight: 700; }
  a:focus-visible { outline: 2px solid #3535a7; outline-offset: 2px; }
  figure { margin: 0; }
  img { display: block; width: 100%; height: clamp(9rem, 54vh, 18rem); object-fit: contain; background: #f4f4f5; border-radius: .5rem; }
  figcaption { margin-top: .5rem; white-space: pre-wrap; }
  .full-flow { display: inline-flex; align-items: center; min-height: 44px; margin-top: .25rem; font-weight: 600; }
</style>
</head>
<body><main>${body}</main></body>
</html>`,
    { status, headers }
  );
}

function screenshotMarkup(imageUrl: string, imageAlt: string, detailUrl: URL): string {
  const url = imageUrl.trim() ? URL.parse(imageUrl, detailUrl) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    return '<p>단계 이미지를 표시할 수 없어요.</p>';
  }

  let src = url.href;
  if (url.origin === detailUrl.origin) {
    const sameOriginPrefix = url.pathname.startsWith('//') ? '/.' : '';
    src = `${sameOriginPrefix}${url.pathname}${url.search}${url.hash}`;
  }
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(imageAlt)}">`;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await container.serverApolloClient
    .query({
      query: VisualFlowOnDetailDocument,
      variables: { id },
      fetchPolicy: 'no-cache',
      context: { fetchOptions: { cache: 'no-store' } },
    })
    .catch(() => null);

  if (!result) {
    const message = '플로우를 불러오지 못했어요.';
    return respond(message, `<h1>${message}</h1><p><a href="">다시 시도</a></p>`, 503);
  }

  const flow = result.data?.visualFlow;
  if (!flow) {
    const message = '공개된 플로우를 찾을 수 없어요.';
    return respond(message, `<h1>${message}</h1>`, 404);
  }

  const steps = mainPathStart(flow.steps, PREVIEW_STEP_COUNT);
  const requestedStep = new URL(request.url).searchParams.get('step');
  const requestedNumber = Number(requestedStep);
  const stepNumber =
    String(requestedNumber) === requestedStep &&
    Number.isInteger(requestedNumber) &&
    requestedNumber >= 1 &&
    requestedNumber <= steps.length
      ? requestedNumber
      : 1;
  const step = steps[stepNumber - 1];
  const stepLinks = steps.map((_, index) => {
    const number = index + 1;
    const current = number === stepNumber ? ' aria-current="step"' : '';
    return `<a href="?step=${number}"${current}>${number}단계</a>`;
  });
  const detailPath = `/flows/${encodeURIComponent(flow.id)}?step=${stepNumber}`;
  // Keep same-origin images relative to the browser's origin, including on proxied hosts.
  const detailUrl = new URL(detailPath, 'https://visual.invalid');
  const preview = step
    ? `<nav aria-label="미리보기 단계">${stepLinks.join('')}</nav>
       <figure>${screenshotMarkup(step.screenshot.imageUrl, step.screenshot.imageAlt, detailUrl)}<figcaption>${escapeHtml(step.caption)}</figcaption></figure>`
    : '<p>등록된 단계가 없습니다.</p>';

  return respond(
    flow.title,
    `<h1>${escapeHtml(flow.title)}</h1>${preview}
     <a class="full-flow" href="${detailPath}" target="_blank" rel="noopener noreferrer">다른 Visual에서 전체 플로우 보기 (새 탭)</a>`
  );
}
