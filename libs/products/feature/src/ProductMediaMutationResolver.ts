import { GetCompany } from '@darun/companies-domain';
import {
  AddProductLink,
  AddProductScreenshot,
  DeleteProductScreenshot,
  GenerateProductDescriptionCandidate,
  type ProductDescriptionEvidenceSelection,
  GetProduct,
  RegisterProductCompany,
  UpdateProductLink,
  UpdateProductScreenshot,
  productNotFound,
  productCompanyNotFound,
} from '@darun/products-domain';
import { ProductDescriptionJobService } from '@darun/products-service';
import { AuthRole } from '@darun/utils-apollo-server';
import { Arg, Authorized, Ctx, Mutation, Resolver } from 'type-graphql';
import { AddProductLinkInput } from './graphs/AddProductLink';
import { AddProductLinkPayload } from './graphs/AddProductLink';
import { AddProductScreenshotInput } from './graphs/AddProductScreenshot';
import { AddProductScreenshotPayload } from './graphs/AddProductScreenshot';
import { DeleteProductScreenshotPayload } from './graphs/DeleteProductScreenshot';
import {
  GenerateProductDescriptionFromEvidenceInput,
  GenerateProductDescriptionInput,
  GenerateProductDescriptionPayload,
} from './graphs/GenerateProductDescription';
import { Product } from './graphs/Product';
import { RegisterProductCompanyInput } from './graphs/RegisterProductCompany';
import { RegisterProductCompanyPayload } from './graphs/RegisterProductCompany';
import { withAdminScreenshotScope } from './graphs/Screenshot';
import { UpdateProductLinkInput } from './graphs/UpdateProductLink';
import { UpdateProductLinkPayload } from './graphs/UpdateProductLink';
import { UpdateProductScreenshotInput } from './graphs/UpdateProductScreenshot';
import { UpdateProductScreenshotPayload } from './graphs/UpdateProductScreenshot';
import { ProductCoreMutationResolver } from './ProductCoreMutationResolver';

@Resolver(() => Product)
export class ProductMediaMutationResolver extends ProductCoreMutationResolver {
  protected readonly mutationContracts = {
    addProductScreenshot: 'fatal',
    addProductLink: 'fatal',
    updateProductLink: 'fatal',
    registerProductCompany: 'fatal',
    generateProductDescription: 'fatal',
    generateProductDescriptionFromEvidence: 'fatal',
    deleteProductScreenshot: 'fatal',
    updateProductScreenshot: 'fatal',
  } as const;

  constructor(
    createProductUseCase: ProductCoreMutationResolver['createProductUseCase'],
    editProductUseCase: ProductCoreMutationResolver['editProductUseCase'],
    updateProductTagUseCase: ProductCoreMutationResolver['updateProductTagUseCase'],
    getProductUseCase: GetProduct,
    getProductTagsUseCase: ProductCoreMutationResolver['getProductTagsUseCase'],
    protected readonly getCompanyUseCase: GetCompany,
    protected readonly addProductScreenshotUseCase: AddProductScreenshot,
    protected readonly deleteProductScreenshotUseCase: DeleteProductScreenshot,
    protected readonly addProductLinkUseCase: AddProductLink,
    protected readonly updateProductLinkUseCase: UpdateProductLink,
    protected readonly updateProductScreenshotUseCase: UpdateProductScreenshot,
    protected readonly registerProductCompanyUseCase: RegisterProductCompany,
    protected readonly generateProductDescriptionUseCase: GenerateProductDescriptionCandidate,
    protected readonly productDescriptionJobService?: ProductDescriptionJobService
  ) {
    super(createProductUseCase, editProductUseCase, updateProductTagUseCase, getProductUseCase, getProductTagsUseCase);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => AddProductScreenshotPayload)
  async addProductScreenshot(
    @Arg('slug') slug: string,
    @Arg('input') input: AddProductScreenshotInput,
    @Ctx('screenshotRegistrationId') requestId?: unknown
  ): Promise<AddProductScreenshotPayload> {
    const product = await this.getProductUseCase.execute({ slug });

    if (!product) {
      throw productNotFound();
    }

    const screenshot = await this.addProductScreenshotUseCase.execute({
      productId: product.id,
      requestId,
      imageUrl: input.imageUrl,
      imageAlt: input.imageAlt,
      title: input.title ?? null,
      platform: input.platform ?? null,
      screenType: input.screenType ?? null,
      capturedOn: input.capturedOn,
      appVersion: input.appVersion,
      screenLocale: input.screenLocale,
    });

    return {
      product: await this.getProductUseCase.execute({ slug }),
      screenshot: withAdminScreenshotScope(screenshot),
    };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => UpdateProductScreenshotPayload)
  async updateProductScreenshot(
    @Arg('input') input: UpdateProductScreenshotInput
  ): Promise<UpdateProductScreenshotPayload> {
    const screenshot = await this.updateProductScreenshotUseCase.execute({
      id: input.id,
      imageAlt: input.imageAlt,
      title: input.title,
      ...(input.expectedImageUrl != null ? { expectedImageUrl: input.expectedImageUrl } : {}),
      platform: input.platform,
      screenType: input.screenType,
      capturedOn: input.capturedOn,
      appVersion: input.appVersion,
      screenLocale: input.screenLocale,
      ...(input.uiElements !== undefined ? { uiElements: input.uiElements ?? null } : {}),
    });

    return {
      screenshot: withAdminScreenshotScope(screenshot),
    };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => AddProductLinkPayload)
  async addProductLink(
    @Arg('slug') slug: string,
    @Arg('input') input: AddProductLinkInput
  ): Promise<AddProductLinkPayload> {
    const product = await this.getProductUseCase.execute({ slug });

    if (!product) {
      throw productNotFound();
    }

    await this.addProductLinkUseCase.execute({
      ...input,
      productId: product.id,
    });

    return {
      product: await this.getProductUseCase.execute({ slug }),
    };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => UpdateProductLinkPayload)
  async updateProductLink(
    @Arg('slug') slug: string,
    @Arg('id') id: string,
    @Arg('input') input: UpdateProductLinkInput
  ): Promise<UpdateProductLinkPayload> {
    const product = await this.getProductUseCase.execute({ slug });

    if (!product) {
      throw productNotFound();
    }

    await this.updateProductLinkUseCase.execute({
      ...input,
      linkId: id,
      productId: product.id,
    });

    return {
      product: await this.getProductUseCase.execute({ slug }),
    };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => RegisterProductCompanyPayload)
  async registerProductCompany(
    @Arg('slug') slug: string,
    @Arg('input') input: RegisterProductCompanyInput
  ): Promise<RegisterProductCompanyPayload> {
    const product = await this.getProductUseCase.execute({ slug });
    const company = await this.getCompanyUseCase.execute({
      id: input.companyId,
    });

    if (!product) {
      throw productNotFound();
    }

    if (!company) {
      throw productCompanyNotFound();
    }

    await this.registerProductCompanyUseCase.execute({
      productId: product.id,
      companyId: company.id,
    });

    return {
      product: await this.getProductUseCase.execute({ slug }),
    };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => GenerateProductDescriptionPayload)
  async generateProductDescription(
    @Arg('input') input: GenerateProductDescriptionInput
  ): Promise<GenerateProductDescriptionPayload> {
    return this.startProductDescription(input);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => GenerateProductDescriptionPayload)
  async generateProductDescriptionFromEvidence(
    @Arg('input') input: GenerateProductDescriptionFromEvidenceInput
  ): Promise<GenerateProductDescriptionPayload> {
    return this.startProductDescription(input, { version: 1, ids: input.evidenceIds });
  }

  private async startProductDescription(
    input: GenerateProductDescriptionInput,
    evidenceSelection?: ProductDescriptionEvidenceSelection
  ): Promise<GenerateProductDescriptionPayload> {
    if (this.productDescriptionJobService) {
      const { product, job } = await this.productDescriptionJobService.requestProductDescriptionJob(
        { slug: input.slug },
        input.requestId,
        evidenceSelection
      );

      return {
        product,
        job: {
          id: job.id,
          productId: job.productId,
          status: job.status,
          dispatchStatus: job.dispatchStatus,
          runNotBefore: job.runNotBefore,
          nextDispatchAt: job.nextDispatchAt,
          retryOfJobId: job.retryOfJobId ?? undefined,
          message: job.message ?? undefined,
          error: job.error ?? undefined,
          candidateHtml: job.candidateHtml ?? undefined,
          appliedAt: job.appliedAt ?? undefined,
        },
      };
    }

    if (evidenceSelection) throw new Error('소개 생성 작업을 저장할 수 없습니다.');
    const product = await this.getProductUseCase.execute({ slug: input.slug });

    if (!product) {
      throw productNotFound();
    }

    const candidateResult = await this.generateProductDescriptionUseCase.execute({
      productId: product.id,
    });

    return {
      product,
      job: {
        id: `candidate-${product.id}`,
        productId: product.id,
        status: 'completed',
        message: 'AI 소개 초안 생성이 완료되었습니다.',
        candidateHtml: candidateResult.candidateHtml,
        evidenceHash: candidateResult.evidenceHash,
        baseDescriptionHash: candidateResult.baseDescriptionHash,
      },
    };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => DeleteProductScreenshotPayload)
  async deleteProductScreenshot(@Arg('id') id: string): Promise<DeleteProductScreenshotPayload> {
    await this.deleteProductScreenshotUseCase.execute(id);

    return {
      success: true,
    };
  }
}
