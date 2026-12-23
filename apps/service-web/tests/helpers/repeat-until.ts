import { expect } from '@playwright/test';

// The server-rendered page is visible and `load` (or Next's `__NEXT_HYDRATED`) fires before React hydrates the page
// body, and a click or key press that lands earlier is dropped without running its handler. Repeat the action until
// its effect shows. Use it only for actions whose repeat is harmless, such as opening a menu or adding an item: an
// action that toggles state must skip itself once the effect is in place, so a late handler run cannot undo it, and
// navigation must not be repeated because a second press aborts the first. Keep the effect's own timeout short so
// each attempt ends quickly.
export async function repeatUntil(action: () => Promise<unknown>, effect: () => Promise<unknown>) {
  await expect(async () => {
    await action();
    await effect();
  }).toPass({ intervals: [250, 500, 1_000], timeout: 20_000 });
}
