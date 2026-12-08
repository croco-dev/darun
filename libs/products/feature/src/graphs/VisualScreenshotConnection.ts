import { PageInfo } from '@darun/utils-apollo-server';
import { Field, Int, ObjectType, registerEnumType } from 'type-graphql';
import { VisualScreenshot } from './VisualScreenshot';

export enum VisualCapturePeriodGraph {
  LAST_30_DAYS = 'LAST_30_DAYS',
  LAST_YEAR = 'LAST_YEAR',
  UNKNOWN = 'UNKNOWN',
}

registerEnumType(VisualCapturePeriodGraph, { name: 'VisualCapturePeriod' });

enum VisualScreenshotRelaxationFilter {
  QUERY = 'QUERY',
  PLATFORM = 'PLATFORM',
  SCREEN_TYPE = 'SCREEN_TYPE',
  UI_ELEMENTS = 'UI_ELEMENTS',
  PRODUCT = 'PRODUCT',
  CAPTURE_PERIOD = 'CAPTURE_PERIOD',
  SCREEN_LANGUAGE = 'SCREEN_LANGUAGE',
}

registerEnumType(VisualScreenshotRelaxationFilter, { name: 'VisualScreenshotRelaxationFilter' });

@ObjectType('VisualScreenshotRelaxation')
class VisualScreenshotRelaxation {
  @Field(() => VisualScreenshotRelaxationFilter)
  filter: keyof typeof VisualScreenshotRelaxationFilter;

  @Field(() => Int)
  totalCount: number;
}

@ObjectType('VisualScreenshotConnection')
export class VisualScreenshotConnection {
  @Field(() => Int)
  totalCount: number;

  @Field(() => PageInfo)
  pageInfo: PageInfo;

  @Field(() => [VisualScreenshotEdge])
  edges: VisualScreenshotEdge[];

  @Field(() => [VisualScreenshotRelaxation], { nullable: true })
  relaxations?: VisualScreenshotRelaxation[];
}

@ObjectType('VisualScreenshotEdge')
export class VisualScreenshotEdge {
  @Field()
  cursor: string;

  @Field(() => VisualScreenshot)
  node: VisualScreenshot;
}
