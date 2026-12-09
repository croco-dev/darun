// Every screen and flow thumbnail shares one 9:16 frame with the whole image visible.
// Phone screens nearly fill it and wider web screens are letterboxed, so rows line up across mixed platforms.
export const SCREEN_THUMB_FRAME_CLASS_NAME =
  'relative aspect-[9/16] w-full overflow-hidden rounded-xl border border-border bg-muted';

export const GALLERY_GRID_CLASS_NAME =
  'grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-4 md:gap-x-4 md:gap-y-8 lg:grid-cols-5 xl:grid-cols-6';
