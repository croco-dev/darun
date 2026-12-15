import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';

/** The next step offered by empty lists: every list here is built from screens. */
export function BrowseScreensButton() {
  return (
    <Button as={Link} href="/" variant="shadow" color="secondary" size="sm" className="min-h-11">
      <span className="whitespace-nowrap">화면 둘러보기</span>
    </Button>
  );
}
