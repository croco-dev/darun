import type { VisualPlatform, VisualScreenType } from '@darun/products-domain';
import { Field, ID, ObjectType } from 'type-graphql';
import { VisualPlatformGraph } from './VisualPlatform';
import { VisualScreenTypeGraph } from './VisualScreenType';

@ObjectType('Screenshot', { description: '제품 스크린샷' })
export class Screenshot {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  imageUrl: string;

  @Field(() => String)
  imageAlt: string;

  @Field(() => String, { nullable: true })
  title?: string | null;

  @Field(() => VisualPlatformGraph, { nullable: true })
  platform?: VisualPlatform | null;

  @Field(() => VisualScreenTypeGraph, { nullable: true })
  screenType?: VisualScreenType | null;

  @Field(() => String, { nullable: true })
  capturedOn?: string | null;

  @Field(() => String, { nullable: true })
  appVersion?: string | null;

  @Field(() => String, { nullable: true })
  screenLocale?: string | null;
}

const adminScreenshotReads = new WeakSet<Screenshot>();

// Mark a fresh projection from an admin-authorized resolver, leaving shared source rows untouched.
export function withAdminScreenshotScope<T extends Screenshot | null | undefined>(screenshot: T): T {
  if (!screenshot) return screenshot;
  const result = Object.create(
    Object.getPrototypeOf(screenshot),
    Object.getOwnPropertyDescriptors(screenshot)
  ) as NonNullable<T>;
  adminScreenshotReads.add(result);
  return result;
}

export function hasAdminScreenshotScope(screenshot: Screenshot) {
  return adminScreenshotReads.has(screenshot);
}
