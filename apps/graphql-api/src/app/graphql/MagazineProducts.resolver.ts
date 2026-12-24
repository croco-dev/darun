import type { PostgresqlMagazineRepository } from '@darun/magazines-datasource';
import { MagazineRepositoryToken } from '@darun/magazines-domain';
import { Magazine } from '@darun/magazines-feature/server';
import { ProductRepositoryToken, type ProductRepository } from '@darun/products-domain';
import { AuthRole, type GraphQLContext } from '@darun/utils-apollo-server';
import DataLoader from 'dataloader';
import type { GraphQLResolveInfo } from 'graphql';
import { Authorized, Ctx, Field, FieldResolver, ID, Info, ObjectType, Resolver, Root } from 'type-graphql';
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

  private loaders(context: GraphQLContext, info: GraphQLResolveInfo) {
    let loaders = this.requestLoaders.get(context);
    if (!loaders) {
      // Serial mutation fields may update the same references before reading them again.
      const cache = info.operation.operation === 'query';
      loaders = {
        references: new DataLoader(ids => this.magazines.findProductReferenceIds(ids), {
          cache,
          maxBatchSize: 100,
        }),
        published: new DataLoader(ids => this.products.findPublishedByIds([...ids]), {
          cache,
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
    @Ctx() context: GraphQLContext,
    @Info() info: GraphQLResolveInfo
  ): Promise<MagazineFeaturedProduct[]> {
    if (!magazine.publishedAt) return [];
    const { references, published } = this.loaders(context, info);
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
    @Ctx() context: GraphQLContext,
    @Info() info: GraphQLResolveInfo
  ): Promise<AdminMagazineProductReference[] | null> {
    try {
      const { references, published } = this.loaders(context, info);
      const ids = await references.load(magazine.id);
      return await Promise.all(
        ids.map(async productId => {
          const [product, publicProduct] = await Promise.all([
            this.products.findOneById(productId),
            published.load(productId),
          ]);
          return { productId, name: product?.name ?? null, isPublished: publicProduct !== null };
        })
      );
    } catch {
      console.error('Admin magazine product references lookup failed', magazine.id);
      return null;
    }
  }
}
