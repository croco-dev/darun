import { StatusScreen } from '@/components/StatusScreen';
import { textLinkClassName } from '@/components/styles';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';

export default function AuthCodeError() {
  return (
    <StatusScreen
      title="이메일 인증을 완료하지 못했습니다"
      description="인증 링크가 만료되었거나 이미 사용되었을 수 있습니다. 이미 인증을 마쳤다면 로그인해 주세요. 인증 이메일을 받았다면 가장 최근 링크를 확인해 주세요."
    >
      <Button as={Link} href="/auth/signin" className="min-h-10">
        로그인으로 돌아가기
      </Button>
      <Link href="/auth/signup" className={`inline-flex min-h-10 items-center text-sm ${textLinkClassName}`}>
        회원가입으로 이동
      </Link>
    </StatusScreen>
  );
}
