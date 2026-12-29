import { VisualFlowOnDetailDocument } from '@darun/provider-graphql';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../app/embed/flows/[id]/route';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock('../app/serverContainer', () => ({ container: { serverApolloClient: { query } } }));

const flow = {
  id: 'public-flow',
  title: '사용자 가입',
  steps: Array.from({ length: 5 }, (_, index) => ({
    caption: `공개 설명 ${index + 1}`,
    screenshot: {
      imageUrl: `https://res.cloudinary.com/darun/step-${index + 1}.png`,
      imageAlt: `공개 화면 ${index + 1}`,
    },
  })),
};

const fetchCard = (search = '') =>
  GET(new Request(`https://visual.darun.io/embed/flows/public-flow${search}`), {
    params: Promise.resolve({ id: flow.id }),
  });

describe('public flow embed', () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({ data: { visualFlow: flow } });
  });

  it('renders the requested preview step and links to the full flow in a separate tab', async () => {
    const response = await fetchCard('?step=3');
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Content-Security-Policy')).toContain('frame-ancestors *');
    expect(query).toHaveBeenCalledWith({
      query: VisualFlowOnDetailDocument,
      variables: { id: flow.id },
      fetchPolicy: 'no-cache',
      context: { fetchOptions: { cache: 'no-store' } },
    });
    expect(html).toContain('<a href="?step=3" aria-current="step">3단계</a>');
    expect(html).toContain('step-3.png');
    expect(html).toContain('<figcaption>공개 설명 3</figcaption>');
    expect(html).toContain('href="/flows/public-flow?step=3" target="_blank" rel="noopener noreferrer"');
    expect(html).not.toMatch(/step=4|step=5|공개 설명 [1245]/);
  });

  it('offers only existing steps and returns to the first when the requested step is outside the preview', async () => {
    query.mockResolvedValueOnce({ data: { visualFlow: { ...flow, steps: flow.steps.slice(0, 2) } } });

    const html = await (await fetchCard('?step=3')).text();

    expect(html).toContain('<a href="?step=1" aria-current="step">1단계</a>');
    expect(html).toContain('href="?step=2"');
    expect(html).not.toContain('step=3');
  });

  it.each([
    { from: 0, to: 2, shown: ['1', '2'] },
    { from: 0, to: 1, shown: ['1', '2', '3'] },
    { from: 1, to: 3, shown: ['1', '2', '3'] },
  ])('follows only the default path when step $from branches to $to', async ({ from, to, shown }) => {
    const steps = flow.steps.map((step, index) => ({
      ...step,
      screenshot: { ...step.screenshot, id: `s${index}` },
      branchTargetScreenshotId: index === from ? `s${to}` : null,
    }));
    query.mockResolvedValue({ data: { visualFlow: { ...flow, steps } } });

    const html = await (await fetchCard()).text();
    expect([...html.matchAll(/href="\?step=(\d)"/g)].map(([, number]) => number)).toEqual(shown);

    const last = shown.length;
    const outside = await (await fetchCard(`?step=${last + 1}`)).text();
    expect(outside).toContain('<a href="?step=1" aria-current="step">1단계</a>');
    expect(await (await fetchCard(`?step=${last}`)).text()).toContain(`href="/flows/public-flow?step=${last}"`);
  });

  it('removes content when the same public lookup stops returning it', async () => {
    expect(await (await fetchCard('?step=2')).text()).toContain('공개 설명 2');

    query.mockResolvedValueOnce({ data: { visualFlow: null } });

    const response = await fetchCard('?step=2');
    const html = await response.text();
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(html).not.toMatch(/사용자 가입|공개 설명|<img|전체 플로우 보기/);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('keeps failure details out of the card and permits a new request', async () => {
    query.mockRejectedValueOnce(new Error('internal upstream details'));

    const response = await fetchCard();
    const html = await response.text();
    expect(response.status).toBe(503);
    expect(html).toContain('다시 시도');
    expect(html).not.toContain('internal upstream details');
    expect((await fetchCard()).status).toBe(200);
  });

  it.each([
    ['/images/main-hero-banner.png', '/images/main-hero-banner.png'],
    ['screenshots/step.png', '/flows/screenshots/step.png'],
    ['/folder/..//images/step.png', '/.//images/step.png'],
    ['//res.cloudinary.com/darun/step.png', 'https://res.cloudinary.com/darun/step.png'],
  ])('resolves the stored screenshot source %s as on the public detail', async (imageUrl, expectedUrl) => {
    query.mockResolvedValueOnce({
      data: {
        visualFlow: {
          ...flow,
          steps: [{ caption: '단계 설명', screenshot: { imageUrl, imageAlt: '화면' } }],
        },
      },
    });

    expect(await (await fetchCard()).text()).toContain(`<img src="${expectedUrl}" alt="화면">`);
  });

  it('escapes display text and treats an unsupported image URL as unavailable', async () => {
    query.mockResolvedValue({
      data: {
        visualFlow: {
          ...flow,
          title: '<b>제목</b>',
          steps: [
            { caption: '<b>설명</b>', screenshot: { imageUrl: 'data:text/plain,screen', imageAlt: '미리보기' } },
            {
              caption: '두 번째 화면',
              screenshot: { imageUrl: 'https://res.cloudinary.com/screen.png?a=1&b=2', imageAlt: '"화면" & 설명' },
            },
          ],
        },
      },
    });
    const html = await (await fetchCard()).text();
    expect(html).toContain('&lt;b&gt;제목&lt;/b&gt;');
    expect(html).toContain('&lt;b&gt;설명&lt;/b&gt;');
    expect(html).not.toContain('<img');
    expect(html).toContain('단계 이미지를 표시할 수 없어요.');

    const withImage = await (await fetchCard('?step=2')).text();
    expect(withImage).toContain('screen.png?a=1&amp;b=2');
    expect(withImage).toContain('alt="&quot;화면&quot; &amp; 설명"');
  });
});
