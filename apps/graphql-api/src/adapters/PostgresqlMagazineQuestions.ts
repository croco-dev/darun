import { magazineInvalidArgs, magazineRevisionConflict } from '@darun/magazines-domain';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, count, desc, eq, gt, isNotNull, lt, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { Inject, Service } from 'typedi';
import {
  magazineQuestions as questions,
  magazines,
} from '../../../../libs/magazines/datasource/src/entities/MagazineSchema';

const answer = alias(magazines, 'answer');
const publishedSource = (id: string) => and(eq(magazines.id, id), isNotNull(magazines.publishedAt));

@Service()
export class PostgresqlMagazineQuestions {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async submit(magazineId: string, requestId: string, question: string, senderHash: string) {
    return this.db.transaction(async tx => {
      const [source] = await tx
        .select({ id: magazines.id })
        .from(magazines)
        .where(publishedSource(magazineId))
        .for('share');
      if (!source) throw magazineInvalidArgs('발행된 글에만 질문을 남길 수 있습니다.');
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${senderHash},0))`);
      const prior = async () => {
        const [existing] = await tx
          .select({ magazineId: questions.magazineId, question: questions.question })
          .from(questions)
          .where(eq(questions.requestId, requestId));
        if (existing && (existing.magazineId !== magazineId || existing.question !== question))
          throw magazineInvalidArgs('이미 사용한 요청입니다.');
        return existing;
      };
      if (await prior()) return true;
      const [recent] = await tx
        .select({ total: count() })
        .from(questions)
        .where(
          and(
            eq(questions.senderHash, senderHash),
            gt(questions.createdAt, sql`statement_timestamp() - interval '1 minute'`)
          )
        );
      if (recent.total >= 10) throw magazineInvalidArgs('잠시 후 다시 질문을 보내 주세요.');
      const [inserted] = await tx
        .insert(questions)
        .values({ magazineId, requestId, question, senderHash })
        .onConflictDoNothing({ target: questions.requestId })
        .returning({ id: questions.id });
      return !!inserted || !!(await prior());
    });
  }

  list(magazineId: string, before?: string) {
    return this.db
      .select({
        id: questions.id,
        question: questions.question,
        revision: questions.revision,
        publicQuestion: questions.publicQuestion,
        answerSlug: answer.slug,
      })
      .from(questions)
      .leftJoin(answer, eq(questions.answerId, answer.id))
      .where(and(eq(questions.magazineId, magazineId), before ? lt(questions.id, before) : undefined))
      .orderBy(desc(questions.id))
      .limit(21);
  }

  async review(id: string, revision: number, publicQuestion: string | null, answerSlug: string | null) {
    return this.db.transaction(async tx => {
      const [target] = answerSlug
        ? await tx
            .select({ id: magazines.id })
            .from(magazines)
            .where(and(eq(magazines.slug, answerSlug), isNotNull(magazines.publishedAt)))
            .for('share')
        : [];
      if (answerSlug && !target) throw magazineInvalidArgs('발행한 답변 글의 슬러그를 확인해 주세요.');
      const [updated] = await tx
        .update(questions)
        .set({ publicQuestion, answerId: target?.id ?? null, revision: revision + 1 })
        .where(
          and(
            eq(questions.id, id),
            eq(questions.revision, revision),
            target ? ne(questions.magazineId, target.id) : undefined
          )
        )
        .returning({ id: questions.id });
      if (updated) return true;
      const [current] = target
        ? await tx
            .select({ id: questions.id })
            .from(questions)
            .where(and(eq(questions.id, id), eq(questions.revision, revision), eq(questions.magazineId, target.id)))
        : [];
      if (current)
        throw magazineInvalidArgs('질문을 받은 글은 답변으로 연결할 수 없습니다. 다른 발행 글의 주소를 입력해 주세요.');
      throw magazineRevisionConflict();
    });
  }

  answers(magazineId: string) {
    return this.db
      .select({ question: sql<string>`${questions.publicQuestion}`, title: answer.title, slug: answer.slug })
      .from(questions)
      .innerJoin(magazines, eq(questions.magazineId, magazines.id))
      .innerJoin(answer, eq(questions.answerId, answer.id))
      .where(and(publishedSource(magazineId), isNotNull(answer.publishedAt), isNotNull(questions.publicQuestion)))
      .orderBy(desc(questions.id));
  }
}
