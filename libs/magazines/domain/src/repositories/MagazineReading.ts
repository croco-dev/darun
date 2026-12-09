export type MagazineReadingLink = {
  slug: string;
  title: string;
};

export type MagazineReading = {
  authorId: string;
  otherArticles: MagazineReadingLink[];
  hasMoreArticles: boolean;
  series: {
    name: string;
    position: number;
    total: number;
    first: MagazineReadingLink;
    previous: MagazineReadingLink | null;
    next: MagazineReadingLink | null;
  } | null;
};
