import { DrizzleToken, type Drizzle } from '@darun/provider-database';
import { and, asc, DrizzleQueryError, eq } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { products } from '../entities/ProductSchema';
import { workExampleProductForeignKey, workExamples, type WorkExampleKind } from '../entities/WorkExamplesSchema';
import { publicProduct } from './publicProduct';

const exampleColumns = {
  id: workExamples.id,
  titleKo: workExamples.titleKo,
  titleEn: workExamples.titleEn,
  descriptionKo: workExamples.descriptionKo,
  descriptionEn: workExamples.descriptionEn,
  exampleUrl: workExamples.exampleUrl,
  templateUrl: workExamples.templateUrl,
};
const adminColumns = { ...exampleColumns, kind: workExamples.kind, published: workExamples.published };

type WorkExample = typeof workExamples.$inferSelect;
type SaveWorkExample = Omit<WorkExample, 'id'> & { id?: string };

function isMissingProduct(error: unknown) {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  return (
    cause instanceof Error &&
    'code' in cause &&
    cause.code === '23503' &&
    'constraint_name' in cause &&
    cause.constraint_name === workExampleProductForeignKey
  );
}

@Service()
export class PostgresqlWorkExamples {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  listPublic(kind: WorkExampleKind) {
    return this.db
      .select({ ...exampleColumns, productSlug: products.slug, productName: products.name })
      .from(workExamples)
      .innerJoin(products, and(eq(workExamples.productId, products.id), publicProduct))
      .where(and(eq(workExamples.kind, kind), eq(workExamples.published, true)))
      .orderBy(asc(products.slug), asc(workExamples.id));
  }

  async listAdmin(productId: string) {
    const rows = await this.db
      .select({ example: adminColumns })
      .from(products)
      .leftJoin(workExamples, eq(workExamples.productId, products.id))
      .where(eq(products.id, productId))
      .orderBy(asc(workExamples.id));
    if (!rows.length) return null;
    const examples: Pick<WorkExample, keyof typeof adminColumns>[] = [];
    for (const { example } of rows) {
      if (example) examples.push(example);
    }
    return examples;
  }

  async save({ id, productId, ...example }: SaveWorkExample) {
    if (id !== undefined) {
      const [updated] = await this.db
        .update(workExamples)
        .set(example)
        .where(and(eq(workExamples.id, id), eq(workExamples.productId, productId)))
        .returning(adminColumns);
      return updated ?? null;
    }

    try {
      const [created] = await this.db
        .insert(workExamples)
        .values({ productId, ...example })
        .returning(adminColumns);
      return created;
    } catch (error) {
      if (isMissingProduct(error)) return null;
      throw error;
    }
  }
}
