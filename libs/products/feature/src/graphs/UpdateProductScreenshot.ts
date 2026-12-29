import { Field, ID, InputType, ObjectType } from 'type-graphql';
import { Screenshot } from './Screenshot';
import { VisualPlatformGraph } from './VisualPlatform';
import { VisualScreenTypeGraph } from './VisualScreenType';
import { VisualUiElementGraph } from './VisualUiElement';

@ObjectType('UpdateProductScreenshotPayload')
export class UpdateProductScreenshotPayload {
  @Field(() => Screenshot)
  screenshot: Screenshot;
}

@InputType('UpdateProductScreenshotInput')
export class UpdateProductScreenshotInput {
  @Field(() => ID)
  id: string;

  @Field(() => String, {
    nullable: true,
    description: '생략하면 저장된 대체 텍스트를 유지한다. null이나 공백으로 비울 수 없다.',
  })
  imageAlt?: string | null;

  @Field(() => String, { nullable: true, description: '캡처 정보를 수정하거나 해제할 때 편집을 시작한 이미지 주소' })
  expectedImageUrl?: string | null;

  @Field(() => String, { nullable: true })
  title?: string | null;

  @Field(() => VisualPlatformGraph, { nullable: true })
  platform?: string | null;

  @Field(() => VisualScreenTypeGraph, { nullable: true })
  screenType?: string | null;

  @Field(() => String, { nullable: true })
  capturedOn?: string | null;

  @Field(() => String, { nullable: true })
  appVersion?: string | null;

  @Field(() => String, { nullable: true })
  screenLocale?: string | null;

  @Field(() => [VisualUiElementGraph], { nullable: true })
  uiElements?: VisualUiElementGraph[] | null;
}
