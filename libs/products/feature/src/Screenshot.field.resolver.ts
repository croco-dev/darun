import { ProductScreenshotRepositoryToken } from '@darun/products-domain';
import type { ProductScreenshotRepository, ScreenshotCaptureMetadata, VisualUiElement } from '@darun/products-domain';
import { AuthRole, hasAnyAuthRole, type GraphQLContext } from '@darun/utils-apollo-server';
import DataLoader from 'dataloader';
import { Authorized, createParameterDecorator, Ctx, FieldResolver, Resolver, Root } from 'type-graphql';
import { Inject, Service } from 'typedi';
import { hasAdminScreenshotScope, Screenshot } from './graphs/Screenshot';
import { VisualUiElementGraph } from './graphs/VisualUiElement';

// TypeGraphQL's typed @Root can create a separate object for each field from a plain parent.
const CaptureRoot = createParameterDecorator(({ root }) => root);
type CaptureLoader = DataLoader<Screenshot, ScreenshotCaptureMetadata | null>;

function hasCaptureFields(screenshot: Screenshot) {
  return (
    screenshot.capturedOn !== undefined && screenshot.appVersion !== undefined && screenshot.screenLocale !== undefined
  );
}

@Service()
@Resolver(() => Screenshot)
export class ScreenshotFieldResolver {
  private readonly loaders = new WeakMap<GraphQLContext, DataLoader<string, VisualUiElement[]>>();
  private readonly publicCaptureLoaders = new WeakMap<GraphQLContext, CaptureLoader>();
  private readonly adminCaptureLoaders = new WeakMap<GraphQLContext, CaptureLoader>();

  constructor(
    @Inject(ProductScreenshotRepositoryToken)
    private readonly repository: ProductScreenshotRepository
  ) {}

  @Authorized([AuthRole.Admin])
  @FieldResolver(() => String, { nullable: true })
  captureImageUrl(@Root() screenshot: Screenshot) {
    return screenshot.imageUrl;
  }

  @FieldResolver(() => String, { nullable: true })
  capturedOn(@CaptureRoot screenshot: Screenshot, @Ctx() context: GraphQLContext) {
    return this.captureValue(screenshot, context, 'capturedOn');
  }

  @FieldResolver(() => String, { nullable: true })
  appVersion(@CaptureRoot screenshot: Screenshot, @Ctx() context: GraphQLContext) {
    return this.captureValue(screenshot, context, 'appVersion');
  }

  @FieldResolver(() => String, { nullable: true })
  screenLocale(@CaptureRoot screenshot: Screenshot, @Ctx() context: GraphQLContext) {
    return this.captureValue(screenshot, context, 'screenLocale');
  }

  private async captureValue(screenshot: Screenshot, context: GraphQLContext, field: keyof ScreenshotCaptureMetadata) {
    if (!screenshot.id) return null;
    // A public query keeps its publication predicate even when the caller is an admin.
    const admin =
      hasAdminScreenshotScope(screenshot) && (await hasAnyAuthRole(context, [AuthRole.Admin]).catch(() => false));
    const loaders = admin ? this.adminCaptureLoaders : this.publicCaptureLoaders;
    let loader = loaders.get(context);
    if (!loader) {
      loader = new DataLoader(
        async screenshots => {
          const reads = admin ? screenshots.filter(row => !hasCaptureFields(row)) : screenshots;
          const ids = [...new Set(reads.map(row => row.id))];
          const metadata = ids.length
            ? await this.repository.findCaptureMetadataByScreenshotIds(ids, admin ? 'admin' : 'public')
            : {};
          return screenshots.map(row => {
            if (admin && hasCaptureFields(row)) return row;
            // Public relations can hold an old image or an old publication state.
            const capture = Object.prototype.hasOwnProperty.call(metadata, row.id) ? metadata[row.id] : null;
            return capture && capture.imageUrl === row.imageUrl ? capture : null;
          });
        },
        // The three fields share their parent object's capture snapshot. Distinct reads or mutation results load again.
        { maxBatchSize: 100 }
      );
      loaders.set(context, loader);
    }
    const capture = await loader.load(screenshot);
    return capture?.[field] ?? null;
  }

  @Authorized([AuthRole.Admin])
  @FieldResolver(() => [VisualUiElementGraph])
  uiElements(@Root() screenshot: Screenshot, @Ctx() context: GraphQLContext): Promise<VisualUiElement[]> {
    let loader = this.loaders.get(context);
    if (!loader) {
      loader = new DataLoader(
        async ids => {
          const elements = await this.repository.findScreenshotUiElementsByScreenshotIds(ids);
          return ids.map(id => elements[id] ?? []);
        },
        // Serial mutations (and HTTP batches) can read classifications after another write.
        { cache: false, maxBatchSize: 100 }
      );
      this.loaders.set(context, loader);
    }
    return loader.load(screenshot.id);
  }
}
