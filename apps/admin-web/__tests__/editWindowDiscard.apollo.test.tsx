// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductUsageConditionsModal } from '../features/products/ProductDetailDescriptionSection/ProductUsageConditionsModal';
import { FeatureReleaseDialog } from '../features/products/ProductDetailFeatureSection/FeatureReleaseDialog';
import { ProductDiscontinuationNoticeControl } from '../features/products/ProductDetailInfoSection/ProductDiscontinuationNoticeControl';
import { ProductWorkExamples } from '../features/products/ProductWorkExamples';
import { answerDiscard, blocksLeaving, closeMethods, closeWindow } from './fixtures/discardPrompt';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

const condition = {
  __typename: 'AdminProductUsageCondition',
  statement: '무료 플랜은 문서 10개까지 만들 수 있습니다.',
  sourceUrl: 'https://example.com/pricing',
  excerpt: 'Up to 10 documents',
  checkedOn: '2026-11-01',
  freeExport: false,
};
const notice = {
  __typename: 'AdminProductDiscontinuationNotice',
  productId: 'product-1',
  productName: '예시 서비스',
  version: '1',
  published: false,
  canPublish: true,
  canWithdraw: false,
  notice: null,
};
const example = {
  __typename: 'AdminWorkExample',
  id: 'example-1',
  kind: 'ROADMAP',
  titleKo: '제품 로드맵 예시',
  titleEn: 'Roadmap',
  descriptionKo: '분기 계획',
  descriptionEn: 'Quarterly plan',
  exampleUrl: 'https://example.com/roadmap',
  templateUrl: null,
  published: false,
};
const release = {
  __typename: 'FeatureRelease',
  releasedOn: '2026-11-01',
  summary: '초안을 자동으로 저장합니다.',
  summaryEn: null,
  sourceUrl: 'https://example.com/release',
  version: '1',
};
const responses: Record<string, object> = {
  AdminProductUsageConditions: {
    adminProductUsageConditions: {
      __typename: 'AdminProductUsageConditions',
      productId: 'product-1',
      revision: 1,
      items: [condition],
    },
  },
  SaveAdminProductUsageConditions: {
    saveAdminProductUsageConditions: { __typename: 'AdminProductUsageConditions', revision: 2 },
  },
  AdminProductDiscontinuationNotice: { adminProductDiscontinuationNotice: notice },
  PublishAdminProductDiscontinuationNotice: {
    publishAdminProductDiscontinuationNotice: { ...notice, version: '2', published: true, canWithdraw: true },
  },
  AdminWorkExamplesOnProduct: { adminWorkExamples: [example] },
  SaveWorkExampleOnProduct: { saveWorkExample: example },
  FeatureReleaseOnAdmin: { featureRelease: release },
  SaveFeatureReleaseOnAdmin: { saveFeatureRelease: true },
};

function mount(ui: ReactElement) {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          observer.next({ data: responses[operation.operationName ?? ''] });
          observer.complete();
        })
    ),
  });
  clients.push(client);
  render(<ApolloProvider client={client}>{ui}</ApolloProvider>);
}

function Toggle({ children }: { children: (close: () => void) => ReactNode }) {
  const [opened, setOpened] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpened(true)}>
        창 열기
      </button>
      {opened && children(() => setOpened(false))}
    </>
  );
}

describe.each([
  {
    title: '사용 조건 수정',
    ui: <Toggle>{close => <ProductUsageConditionsModal slug="sample" onClose={close} />}</Toggle>,
    openButton: '창 열기',
    field: '사용 조건 문장',
    saved: condition.statement,
    saveButton: '사용 조건 저장',
  },
  {
    title: '종료 안내 공개',
    ui: <ProductDiscontinuationNoticeControl slug="sample" />,
    openButton: '종료 안내 작성',
    field: '공개 이름',
    saved: notice.productName,
    saveButton: '안내 공개',
  },
  {
    title: '작업 예시 수정',
    ui: <ProductWorkExamples productId="product-1" />,
    openButton: '제품 로드맵 예시 수정',
    field: '한국어 제목',
    saved: example.titleKo,
    saveButton: '저장',
  },
  {
    title: '자동 저장 · 정식 출시',
    ui: (
      <Toggle>
        {close => <FeatureReleaseDialog feature={{ id: 'feature-1', name: '자동 저장' }} onClose={close} />}
      </Toggle>
    ),
    openButton: '창 열기',
    field: '달라진 점',
    saved: release.summary,
    saveButton: '저장',
  },
])('$title 창', ({ title, ui, openButton, field, saved, saveButton }) => {
  const input = () => screen.findByLabelText<HTMLInputElement>(field);
  const open = async () => {
    fireEvent.click(await screen.findByRole('button', { name: openButton }));
    expect((await input()).value).toBe(saved);
  };

  it.each(closeMethods)('고친 뒤 %s(으)로 닫으면 버릴지 묻고 계속 수정하면 입력을 남긴다', async method => {
    mount(ui);
    await open();
    fireEvent.change(await input(), { target: { value: '고치던 내용' } });
    expect(blocksLeaving()).toBe(true);
    closeWindow(title, method);
    answerDiscard('계속 수정');
    expect((await input()).value).toBe('고치던 내용');

    closeWindow(title, method);
    answerDiscard('변경 내용 버리기');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(blocksLeaving()).toBe(false);
    await open();
  });

  it('고친 내용이 없거나 저장이 끝나면 묻지 않고 닫는다', async () => {
    mount(ui);
    await open();
    closeWindow(title, 'Escape');
    expect(screen.queryByRole('dialog')).toBeNull();

    await open();
    fireEvent.change(await input(), { target: { value: '저장할 내용' } });
    fireEvent.submit(screen.getByRole('button', { name: saveButton }).closest('form')!);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
