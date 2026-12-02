import type { ProductDescriptionDocument, ProductDescriptionReviewSnapshot } from '@darun/products-domain';
import { Field, Int, ObjectType } from 'type-graphql';

@ObjectType('ProductDescriptionReviewLink')
class ProductDescriptionReviewLink {
  @Field(() => String)
  label: string;

  @Field(() => String)
  url: string;
}

@ObjectType('ProductDescriptionReviewParagraph')
class ProductDescriptionReviewParagraph {
  @Field(() => String)
  text: string;

  @Field(() => [String])
  evidenceRefs: string[];

  @Field(() => [String], { nullable: true })
  bullets?: string[];

  @Field(() => Boolean, { nullable: true })
  quote?: boolean;

  @Field(() => ProductDescriptionReviewLink, { nullable: true })
  link?: ProductDescriptionReviewLink | null;
}

@ObjectType('ProductDescriptionReviewSection')
class ProductDescriptionReviewSection {
  @Field(() => String)
  title: string;

  @Field(() => [ProductDescriptionReviewParagraph])
  paragraphs: ProductDescriptionReviewParagraph[];
}

@ObjectType('ProductDescriptionReviewDocument')
class ProductDescriptionReviewDocument implements Omit<ProductDescriptionDocument, 'limitations'> {
  @Field(() => ProductDescriptionReviewParagraph)
  intro: ProductDescriptionReviewParagraph;

  @Field(() => [ProductDescriptionReviewSection])
  sections: ProductDescriptionReviewSection[];

  @Field(() => [ProductDescriptionReviewParagraph])
  recommendedIf: ProductDescriptionReviewParagraph[];

  @Field(() => ProductDescriptionReviewParagraph)
  closing: ProductDescriptionReviewParagraph;
}

@ObjectType('ProductDescriptionReviewEvidenceItem')
export class ProductDescriptionReviewEvidenceItem {
  @Field(() => String)
  id: string;

  @Field(() => String)
  kind: ProductDescriptionReviewSnapshot['evidence']['items'][number]['kind'];

  @Field(() => String, { nullable: true })
  title?: string;

  @Field(() => String, { nullable: true })
  text?: string;

  @Field(() => String, { nullable: true })
  url?: string;

  @Field(() => String, { nullable: true })
  displayText?: string;

  @Field(() => String, { nullable: true })
  alt?: string;

  @Field(() => String, { nullable: true })
  platform?: string;

  @Field(() => String, { nullable: true })
  screenType?: string;

  @Field(() => String, { nullable: true })
  description?: string;

  @Field(() => Int, { nullable: true })
  stepCount?: number;

  @Field(() => [String], { nullable: true })
  stepCaptions?: string[];

  @Field(() => String, { nullable: true })
  hostname?: string;

  @Field(() => String, { nullable: true })
  snippet?: string;
}

@ObjectType('ProductDescriptionCandidateReviewSnapshot')
class ProductDescriptionCandidateReviewSnapshot {
  @Field(() => String)
  baseDescriptionHtml: string;

  @Field(() => String)
  productName: string;

  @Field(() => [ProductDescriptionReviewEvidenceItem])
  evidence: ProductDescriptionReviewEvidenceItem[];

  @Field(() => ProductDescriptionReviewDocument)
  candidateDocument: ProductDescriptionReviewDocument;
}

@ObjectType('ProductDescriptionCandidateReview')
export class ProductDescriptionCandidateReview {
  @Field(() => String)
  currentDescriptionHtml: string;

  @Field(() => ProductDescriptionCandidateReviewSnapshot, { nullable: true })
  snapshot: ProductDescriptionCandidateReviewSnapshot | null;
}
