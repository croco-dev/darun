'use client';

import { ArticleCard } from '@darun/magazines-feature';

export type MagazineGridArticle = {
  id: string;
  href: string;
  title: string;
  summary: string | null;
  usageWork?: string;
  backgroundImageUrl: string;
};

type MagazineArticleGridProps = {
  articles: readonly MagazineGridArticle[];
  heading?: 'h2' | 'h3';
};

function getCoverUrl(value: string): string | undefined {
  // Covers uploaded by the editor use Cloudinary. Keep other stored URLs out of the public list.
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && url.origin === 'https://res.cloudinary.com' && !url.username && !url.password) {
      return url.href;
    }
  } catch {
    return undefined;
  }
}

export function MagazineArticleGrid({ articles, heading = 'h2' }: MagazineArticleGridProps) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {articles.map(article => (
        <li key={article.id} className="min-w-0">
          <ArticleCard
            heading={heading}
            href={article.href}
            title={article.title}
            summary={article.summary ?? undefined}
            usageWork={article.usageWork}
            thumbnailImageUri={getCoverUrl(article.backgroundImageUrl)}
          />
        </li>
      ))}
    </ul>
  );
}
