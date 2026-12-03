import type { Drizzle } from '@darun/provider-database';
import { and, eq, exists, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { tags } from '../entities/TagSchema';
import type { ProductSourceTransaction } from './productSourceMutex';

export async function lockProductTagIdentity(tx: ProductSourceTransaction, mode: 'shared' | 'exclusive') {
  await tx.execute(
    mode === 'exclusive'
      ? sql`select pg_advisory_xact_lock(1684107893, 3)`
      : sql`select pg_advisory_xact_lock_shared(1684107893, 3)`
  );
}

export async function findApprovedProductTagSpellings(reader: Pick<Drizzle, 'select'>, names: string[]) {
  const representative = alias(tags, 'approved_representative');
  const linkedAlias = alias(tags, 'approved_alias');
  const matched = await reader
    .select({ name: tags.name, representativeName: sql<string>`coalesce(${representative.name}, ${tags.name})` })
    .from(tags)
    .leftJoin(representative, eq(tags.canonicalTagId, representative.id))
    .where(
      and(
        sql`${tags.name} in (select jsonb_array_elements_text(${JSON.stringify(names)}::jsonb))`,
        or(
          isNotNull(representative.id),
          exists(reader.select({ id: linkedAlias.id }).from(linkedAlias).where(eq(linkedAlias.canonicalTagId, tags.id)))
        )
      )
    );
  return new Map(matched.map(tag => [tag.name, tag.representativeName]));
}

export function matchApprovedProductTagSpelling(approved: ReadonlyMap<string, string>, name: string) {
  const spelling = approved.has(name) ? name : name.trim();
  const representativeName = approved.get(spelling);
  return representativeName === undefined ? undefined : { spelling, representativeName };
}

export async function resolveProductTags(
  tx: ProductSourceTransaction,
  inputs: ReadonlyArray<Pick<typeof tags.$inferInsert, 'name' | 'type' | 'count'>>,
  trimUnmatchedNames = false
) {
  await lockProductTagIdentity(tx, 'shared');
  if (inputs.length === 0) return [];

  const paddedNames = trimUnmatchedNames ? inputs.map(tag => tag.name).filter(name => name !== name.trim()) : [];
  const approved = paddedNames.length > 0 ? await findApprovedProductTagSpellings(tx, paddedNames) : undefined;

  const byName = new Map<string, (typeof inputs)[number]>();
  for (const input of inputs) {
    const name = trimUnmatchedNames ? (approved?.get(input.name) ?? input.name.trim()) : input.name;
    if ((!trimUnmatchedNames || name) && !byName.has(name)) byName.set(name, { ...input, name });
  }
  if (byName.size === 0) return [];
  const sortedInputs = [...byName.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  await tx.insert(tags).values(sortedInputs).onConflictDoNothing({ target: tags.name });
  const matched = await tx
    .select()
    .from(tags)
    .where(
      inArray(
        tags.name,
        sortedInputs.map(tag => tag.name)
      )
    );
  const canonical = new Map(matched.filter(tag => tag.canonicalTagId == null).map(tag => [tag.id, tag]));
  const missingIds = [
    ...new Set(
      matched.flatMap(tag => (tag.canonicalTagId && !canonical.has(tag.canonicalTagId) ? [tag.canonicalTagId] : []))
    ),
  ];
  if (missingIds.length > 0) {
    const targets = await tx
      .select()
      .from(tags)
      .where(and(inArray(tags.id, missingIds), isNull(tags.canonicalTagId)));
    if (targets.length !== missingIds.length) throw new Error('Invalid canonical product tag assignment');
    for (const target of targets) canonical.set(target.id, target);
  }
  return [...canonical.values()];
}
