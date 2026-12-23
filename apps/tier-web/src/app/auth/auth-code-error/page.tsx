import { StatusScreen } from '@/components/StatusScreen';
import { textLinkClassName } from '@/components/styles';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '링크를 열지 못했습니다',
  robots: { index: false },
};

export default function AuthCodeError() {
  return (
    <StatusScreen
      title="링크를 열지 못했습니다"
      description="링크가 만료되었거나 이미 사용되었습니다. 비밀번호 재설정 링크는 요청한 브라우저에서 열어야 합니다."
    >
      <Button as={Link} href="/auth/signin" className="min-h-10">
        로그인으로 돌아가기
      </Button>
      <Link href="/auth/forgot-password" className={`inline-flex min-h-10 items-center text-sm ${textLinkClassName}`}>
        재설정 링크 다시 받기
      </Link>
    </StatusScreen>
  );
}
