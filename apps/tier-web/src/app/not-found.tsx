import { StatusScreen } from '@/components/StatusScreen';
import { textLinkClassName } from '@/components/styles';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';

export default function NotFound() {
  return (
    <StatusScreen
      title="페이지를 찾을 수 없습니다"
      description="주소가 바뀌었거나 삭제된 페이지입니다. 랭킹이나 전체 앱 목록에서 다시 찾아 주세요."
    >
      <Button as={Link} href="/" className="min-h-10">
        랭킹으로 가기
      </Button>
      <Link href="/apps" className={`inline-flex min-h-10 items-center text-sm ${textLinkClassName}`}>
        모든 앱 보기
      </Link>
    </StatusScreen>
  );
}
