import { StatusScreen } from '@/components/StatusScreen';
import { textLinkClassName } from '@/components/styles';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';

export default function AppNotFound() {
  return (
    <StatusScreen
      title="앱을 찾을 수 없습니다"
      description="삭제되었거나 주소가 잘못된 앱입니다. 전체 앱 목록에서 이름으로 검색해 보세요."
    >
      <Button as={Link} href="/apps" className="min-h-10">
        모든 앱에서 검색
      </Button>
      <Link href="/" className={`inline-flex min-h-10 items-center text-sm ${textLinkClassName}`}>
        랭킹으로 가기
      </Link>
    </StatusScreen>
  );
}
