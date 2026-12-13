import { Field, ID, Int, ObjectType } from 'type-graphql';

@ObjectType('MagazineReadingLink')
class MagazineReadingLink {
  @Field(() => String)
  slug: string;

  @Field(() => String)
  title: string;
}

@ObjectType('MagazineSeriesNavigation')
class MagazineSeriesNavigation {
  @Field(() => String)
  name: string;

  @Field(() => Int)
  position: number;

  @Field(() => Int)
  total: number;

  @Field(() => MagazineReadingLink)
  first: MagazineReadingLink;

  @Field(() => MagazineReadingLink, { nullable: true })
  previous: MagazineReadingLink | null;

  @Field(() => MagazineReadingLink, { nullable: true })
  next: MagazineReadingLink | null;
}

@ObjectType('MagazineReading')
export class MagazineReading {
  @Field(() => ID)
  authorId: string;

  @Field(() => [MagazineReadingLink])
  otherArticles: MagazineReadingLink[];

  @Field(() => Boolean)
  hasMoreArticles: boolean;

  @Field(() => MagazineSeriesNavigation, { nullable: true })
  series: MagazineSeriesNavigation | null;
}

@ObjectType('MagazineSeriesSettings')
export class MagazineSeriesSettings {
  @Field(() => String, { nullable: true })
  name: string | null;

  @Field(() => Int, { nullable: true })
  position: number | null;
}

@ObjectType('MagazinePrerequisite')
export class MagazinePrerequisite extends MagazineReadingLink {
  @Field(() => ID) articleId: string;
  @Field(() => String) concept: string;
}

@ObjectType('MagazineCitation')
export class MagazineCitation {
  @Field(() => String) title: string;
  @Field(() => String) url: string;
  @Field(() => [MagazineReadingLink]) relatedArticles: MagazineReadingLink[];
}
