import type { AdminProductLinkChecksQuery, AdminProductLinkCheckStatus } from '@darun/provider-graphql';
import { Button } from '@darun/ui';

export type LinkCheck = AdminProductLinkChecksQuery['adminProductLinkChecks'][number];

const statusLabels = {
  Success: '응답 성공',
  Redirect: '이동 응답',
  ClientError: '요청 오류',
  ServerError: '서버 오류',
  HeadRejected: 'HEAD 요청 거절',
  Unsupported: '점검을 지원하지 않는 주소',
  DnsNotPublic: '공개 주소 확인 실패',
  DnsError: 'DNS 조회 실패',
  Timeout: '응답 시간 초과',
  TlsError: 'TLS 연결 실패',
  HeadersTooLarge: '응답 헤더 한도 초과',
  NetworkError: '연결 실패',
} satisfies Record<AdminProductLinkCheckStatus, string>;

export function ProductLinkCheckResult({ check, url }: { check: LinkCheck | undefined; url: string }) {
  const observation = check?.observation;
  const previousUrl = observation && observation.checkedUrl !== url;
  return (
    <div role="status" className="mt-1 text-xs break-keep text-dark-600">
      {(!observation || previousUrl) && <div>현재 주소 미확인</div>}
      {check?.state === 'Unconfirmed' && <div>마지막 시도의 결과를 확인할 수 없습니다.</div>}
      {observation && <Observation observation={observation} url={url} />}
      {check?.previousObservation && <Observation observation={check.previousObservation} url={url} previous />}
    </div>
  );
}

function Observation({
  observation,
  url,
  previous = false,
}: {
  observation: NonNullable<LinkCheck['observation']>;
  url: string;
  previous?: boolean;
}) {
  const previousUrl = observation.checkedUrl !== url;
  return (
    <div className={previous ? 'mt-1 space-y-0.5 border-t border-dark-200 pt-1' : 'space-y-0.5'}>
      <div>
        {previousUrl ? '이전 주소 · ' : previous ? '이전 점검 · ' : null}
        {statusLabels[observation.status]}
        {observation.httpStatus && ` (${observation.httpStatus})`}
      </div>
      {observation.redirectHost && (
        <div>
          이동 대상 호스트 <span className="break-all">{observation.redirectHost}</span>
        </div>
      )}
      {previousUrl && <div className="break-all">{observation.checkedUrl}</div>}
      <time dateTime={observation.checkedAt}>{new Date(observation.checkedAt).toLocaleString('ko-KR')}</time>
    </div>
  );
}

export function ProductLinkCheckButton({
  label,
  checking,
  failed,
  onCheck,
}: {
  label: string;
  checking: boolean;
  failed: boolean;
  onCheck: () => void;
}) {
  return (
    <>
      <Button
        type="button"
        variant="text"
        color="secondary"
        size="sm"
        className="min-h-10 whitespace-nowrap px-2 py-1.5 font-medium xl:min-h-8"
        disabled={checking}
        title="HTTPS 주소의 HEAD 응답을 기록합니다."
        onClick={onCheck}
        aria-label={`${label} ${checking ? '점검 중' : '링크 점검'}`}
      >
        {checking ? '점검 중' : '점검'}
      </Button>
      {failed && (
        <div role="alert" className="px-1 text-xs break-keep text-destructive">
          점검 요청을 확인하지 못했습니다.
        </div>
      )}
    </>
  );
}
