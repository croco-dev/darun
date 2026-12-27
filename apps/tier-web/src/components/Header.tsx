import { checkIsAdmin } from '@/utils/admin';
import { createClient } from '@/utils/supabase/server';
import { ContentArea, focusRingClassName, Logo } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { isAuthSessionMissingError, type User } from '@supabase/supabase-js';
import { unstable_rethrow } from 'next/navigation';
import { AdminAccessRetry } from './AdminAccessRetry';
import { HeaderNav } from './HeaderNav';
import { UserMenu } from './UserMenu';

export async function Header() {
  let user: User | null = null;
  let isAdmin = false;
  let accessFailed = false;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error && !isAuthSessionMissingError(error)) throw error;
    user = data.user;
    isAdmin = await checkIsAdmin();
  } catch (error) {
    unstable_rethrow(error);
    accessFailed = true;
  }

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur-sm">
      <ContentArea as="div" className="flex min-h-16 items-center justify-between gap-4 py-2">
        <div className="flex min-w-0 items-center gap-3 md:gap-6">
          <Link
            href="/"
            className={`inline-flex min-h-10 min-w-0 items-center gap-2 rounded-lg text-base font-bold tracking-tight text-foreground ${focusRingClassName}`}
          >
            <Logo size={32} />
            다른티어
          </Link>
          <HeaderNav />
        </div>
        <UserMenu user={user} isAdmin={isAdmin} />
      </ContentArea>
      {accessFailed && (
        <ContentArea
          as="div"
          role="status"
          className="flex flex-wrap items-center justify-end gap-2 pb-3 text-sm text-muted-foreground"
        >
          <p>관리자 권한을 확인하지 못했습니다.</p>
          <AdminAccessRetry />
        </ContentArea>
      )}
    </header>
  );
}
