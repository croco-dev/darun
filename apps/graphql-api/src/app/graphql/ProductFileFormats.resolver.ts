import { PostgresqlProductFileFormats } from '@darun/products-datasource';
import { FileFormatAction, normalizeFileExtension, normalizeFileFormatSourceUrl } from '@darun/products-domain';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import {
  Arg,
  Authorized,
  Field,
  ID,
  InputType,
  Mutation,
  ObjectType,
  Query,
  Resolver,
  registerEnumType,
} from 'type-graphql';
import { Service } from 'typedi';

registerEnumType(FileFormatAction, { name: 'FileFormatAction' });

@ObjectType('ProductFileFormat')
class ProductFileFormat {
  @Field(() => String)
  extension: string;

  @Field(() => FileFormatAction)
  action: FileFormatAction;

  @Field(() => String)
  sourceUrl: string;
}

@InputType('SaveAdminProductFileFormatInput')
class SaveProductFileFormatInput {
  @Field(() => ID)
  productId: string;

  @Field(() => String)
  extension: string;

  @Field(() => FileFormatAction)
  action: FileFormatAction;

  @Field(() => String)
  sourceUrl: string;
}

@ObjectType('AdminProductFileFormats')
class AdminProductFileFormats {
  @Field(() => ID)
  productId: string;

  @Field(() => [ProductFileFormat])
  items: ProductFileFormat[];
}

@ObjectType('FileFormatProduct')
class FileFormatProduct {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  slug: string;

  @Field(() => String)
  name: string;

  @Field(() => String)
  sourceUrl: string;
}

@ObjectType('FileFormatProductPage')
class FileFormatProductPage {
  @Field(() => Boolean)
  formatKnown: boolean;

  @Field(() => [FileFormatProduct])
  products: FileFormatProduct[];

  @Field(() => ID, { nullable: true })
  nextAfter: string | null;
}

function requiredExtension(value: string) {
  const extension = normalizeFileExtension(value);
  if (!extension) {
    throw new GraphQLError('파일 확장자를 확인해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
  }
  return extension;
}

function isProductId(value: string) {
  return /^[a-z0-9-]{1,26}$/i.test(value);
}

@Resolver()
@Service()
export class ProductFileFormatsResolver {
  constructor(private readonly formats: PostgresqlProductFileFormats) {}

  @Query(() => FileFormatProductPage, { name: 'productsByFileFormat' })
  discover(
    @Arg('extension', () => String) extension: string,
    @Arg('action', () => FileFormatAction) action: FileFormatAction,
    @Arg('after', () => ID, { nullable: true }) after?: string | null
  ) {
    if (after != null && !isProductId(after)) {
      throw new GraphQLError('페이지 주소를 확인해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
    }
    return this.formats.discover(requiredExtension(extension), action, after);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => AdminProductFileFormats, { name: 'adminProductFileFormats', nullable: true })
  list(@Arg('slug', () => String) slug: string) {
    if (!slug || slug.length > 100 || slug.includes('\0')) {
      throw new GraphQLError('상품 주소를 확인해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
    }
    return this.formats.getBySlug(slug);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => ProductFileFormat, { name: 'saveAdminProductFileFormat' })
  async save(@Arg('input', () => SaveProductFileFormatInput) input: SaveProductFileFormatInput) {
    const extension = requiredExtension(input.extension);
    const sourceUrl = normalizeFileFormatSourceUrl(input.sourceUrl);
    if (!isProductId(input.productId) || !sourceUrl) {
      throw new GraphQLError('상품과 공식 문서 주소를 확인해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
    }
    const saved = await this.formats.save({ productId: input.productId, action: input.action, extension, sourceUrl });
    if (!saved) {
      throw new GraphQLError('상품을 찾을 수 없습니다.', { extensions: { code: 'BAD_USER_INPUT' } });
    }
    return saved;
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean, { name: 'removeAdminProductFileFormat' })
  remove(
    @Arg('productId', () => ID) productId: string,
    @Arg('extension', () => String) extension: string,
    @Arg('action', () => FileFormatAction) action: FileFormatAction
  ) {
    if (!isProductId(productId)) {
      throw new GraphQLError('상품을 확인해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
    }
    return this.formats.remove(productId, requiredExtension(extension), action);
  }
}
