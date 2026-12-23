-- Links added before link roles existed carry no role, so the detail page, the comparison column and the official
-- address lookup find no official site. The editor-written title "공식 홈페이지" names that link; a product that
-- already has an official link, or has more than one such title, is left for an editor to choose.
UPDATE "product_links" AS l
SET "role" = 'official'
WHERE l."role" IS NULL
  AND l."title" = '공식 홈페이지'
  AND NOT EXISTS (
    SELECT 1 FROM "product_links" AS o
    WHERE o."product_id" = l."product_id" AND o."role" = 'official'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "product_links" AS d
    WHERE d."product_id" = l."product_id"
      AND d."id" <> l."id"
      AND d."role" IS NULL
      AND d."title" = '공식 홈페이지'
  );
