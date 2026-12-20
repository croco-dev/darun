import { Button } from '@darun/ui';
import { useLocale } from 'next-intl';

export function SearchResultFailure({ retry }: { retry: () => void }) {
  const ko = useLocale() === 'ko';
  return (
    <div className="flex flex-wrap items-center gap-3" role="alert">
      {ko ? '검색 결과를 불러오지 못했습니다.' : 'Could not load results.'}
      <Button size="sm" variant="shadow" color="secondary" onClick={retry}>
        {ko ? '다시 시도' : 'Try again'}
      </Button>
    </div>
  );
}
