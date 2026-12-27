'use client';

import { gql } from '@apollo/client';
import { useLazyQuery, useMutation } from '@apollo/client/react';
import { AdminOfficialUrlSuggestionsDocument, FinishOfficialUrlSuggestionDocument } from '@darun/provider-graphql';
import { Button } from '@darun/ui';

gql`
  query AdminOfficialUrlSuggestions {
    adminOfficialUrlSuggestions {
      id
      url
    }
  }
  mutation FinishOfficialUrlSuggestion($id: ID!) {
    finishOfficialUrlSuggestion(id: $id)
  }
`;

export function OfficialUrlSuggestions({ onSelect, disabled }: { onSelect: (url: string) => void; disabled: boolean }) {
  const [load, list] = useLazyQuery(AdminOfficialUrlSuggestionsDocument, { fetchPolicy: 'no-cache' });
  const [finish, request] = useMutation(FinishOfficialUrlSuggestionDocument);
  const busy = list.loading || request.loading;
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <Button
        type="button"
        variant="contained"
        color="secondary"
        className="justify-self-start"
        disabled={busy}
        onClick={() => void load().catch(() => {})}
      >
        {list.loading ? '불러오는 중…' : list.called ? '제보 새로고침' : '독자가 제보한 주소 보기'}
      </Button>
      {list.error && <p role="alert">제보를 불러오지 못했습니다.</p>}
      {request.error && <p role="alert">검토를 마치지 못했습니다. 다시 시도해 주세요.</p>}
      {list.data &&
        !list.error &&
        !list.loading &&
        (list.data.adminOfficialUrlSuggestions.length ? (
          <>
            <p>
              주소를 입력한 뒤 기존 서비스와 대조해 주세요. 조사 요청은 별도로 보내며 검토를 마치면 제보가 삭제됩니다.
            </p>
            <ul className="divide-y divide-dark-200">
              {list.data.adminOfficialUrlSuggestions.map(({ id, url }) => (
                <li key={id} className="flex flex-wrap items-center gap-2 py-2">
                  <bdi className="min-w-0 flex-[1_1_15rem] wrap-anywhere">{url}</bdi>
                  <Button type="button" size="sm" disabled={busy || disabled} onClick={() => onSelect(url)}>
                    조사 주소에 입력
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    color="secondary"
                    disabled={busy}
                    onClick={() =>
                      void finish({ variables: { id } })
                        .then(() => load())
                        .catch(() => {})
                    }
                  >
                    검토 완료
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p role="status">검토할 제보가 없습니다.</p>
        ))}
    </div>
  );
}
