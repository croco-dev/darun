import type { PostgresqlMagazineRepository } from '@darun/magazines-datasource';
import { MagazineRepositoryToken } from '@darun/magazines-domain';
import { Magazine } from '@darun/magazines-feature/server';
import { ProductRepositoryToken, type ProductRepository } from '@darun/products-domain';
import { AuthRole, type GraphQLContext } from '@darun/utils-apollo-server';
import DataLoader from 'dataloader';
import { Authorized, Ctx, Field, FieldResolver, ID, ObjectType, Resolver, Root } from 'type-graphql';
import { Inject, Service } from 'typedi';

@ObjectType('MagazineFeaturedProduct')
class MagazineFeaturedProduct {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  name: string;

  @Field(() => String)
  slug: string;

  @Field(() => String)
  summary: string;

  @Field(() => String)
  logoUrl: string;
}

@ObjectType('AdminMagazineProductReference')
class AdminMagazineProductReference {
  @Field(() => ID)
  productId: string;

  @Field(() => String, { nullable: true })
  name: string | null;

  @Field(() => Boolean)
  isPublished: boolean;
}

@Resolver(() => Magazine)
@Service()
export class MagazineProductsResolver {
  constructor(
    @Inject(MagazineRepositoryToken)
    private readonly magazines: Pick<PostgresqlMagazineRepository, 'findProductReferenceIds'>,
    @Inject(ProductRepositoryToken)
    private readonly products: Pick<ProductRepository, 'findOneById' | 'findPublishedByIds'>
  ) {}

  private readonly requestLoaders = new WeakMap<
    GraphQLContext,
    {
      references: DataLoader<string, string[]>;
      published: DataLoader<string, MagazineFeaturedProduct | null>;
    }
  >();

  private loaders(context: GraphQLContext) {
    let loaders = this.requestLoaders.get(context);
    if (!loaders) {
      loaders = {
        references: new DataLoader(ids => this.magazines.findProductReferenceIds(ids), {
          cache: false,
          maxBatchSize: 100,
        }),
        published: new DataLoader(ids => this.products.findPublishedByIds([...ids]), {
          cache: false,
          maxBatchSize: 100,
        }),
      };
      this.requestLoaders.set(context, loaders);
    }
    return loaders;
  }

  @FieldResolver(() => [MagazineFeaturedProduct], { name: 'featuredProducts' })
  async featuredProducts(
    @Root() magazine: Magazine,
    @Ctx() context: GraphQLContext
  ): Promise<MagazineFeaturedProduct[]> {
    if (!magazine.publishedAt) return [];
    const { references, published } = this.loaders(context);
    try {
      const ids = await references.load(magazine.id);
      const products = await Promise.all(ids.map(id => published.load(id)));
      return products.filter(product => product !== null);
    } catch {
      console.error('Magazine featured products lookup failed', magazine.id);
      return [];
    }
  }

  @Authorized([AuthRole.Admin])
  @FieldResolver(() => [AdminMagazineProductReference], { name: 'adminProductReferences', nullable: true })
  async adminProductReferences(
    @Root() magazine: Magazine,
    @Ctx() context: GraphQLContext
  ): Promise<AdminMagazineProductReference[] | null> {
    try {
      const ids = await this.loaders(context).references.load(magazine.id);
      return await Promise.all(
        ids.map(async productId => {
          const product = await this.products.findOneById(productId);
          return { productId, name: product?.name ?? null, isPublished: !!product?.publishedAt };
        })
      );
    } catch {
      console.error('Admin magazine product references lookup failed', magazine.id);
      return null;
    }
  }
}
