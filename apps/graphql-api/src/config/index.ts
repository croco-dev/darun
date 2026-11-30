import 'reflect-metadata';

import './sentry';
import './firebase';
import './storage';
import '@darun/accounts-datasource';
import '@darun/companies-datasource';
import '@darun/search-datasource';
import '@darun/images-datasource';
import '@darun/voting-datasource';
import '@darun/magazines-datasource';
import '@darun/translation-datasource';
import '@darun/products-datasource';
import '../adapters/PostgresqlTranslationSourceStore';
import { CloudinaryImageRepositoryConfig } from '@darun/images-datasource';
import { ProductContentSyncToken, ScreenshotImageAssetsToken } from '@darun/products-domain';
import { BeginAlternativePresentationEditToken } from '@darun/recommendation-datasource';
import { MongodbSearchConnectionToken } from '@darun/search-datasource';
import { eq } from 'drizzle-orm';
import { Container, type ContainerInstance } from 'typedi';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';
import { ProductContentSyncRegistrarToken } from '../../../../libs/products/datasource/src/repositories/productContentSync';
import { nextProductPresentationRevision } from '../../../../libs/products/datasource/src/repositories/productPublicRevision';
import {
  lockProductSource,
  type ProductSourceTransaction,
} from '../../../../libs/products/datasource/src/repositories/productSourceMutex';
import { createCloudinaryScreenshotImages } from '../adapters/cloudinaryScreenshotImages';
import { PostgresqlProductContentSync, registerProductContentSync } from '../adapters/PostgresqlProductContentSync';
import { createMongodbConnection } from './database';
import { CLOUDINARY_CLOUD_NAME, RUNNING_ENV } from './environment';
import { registerLlmClient } from './llmClient';
import { registerRepositoryAliases } from './repositoryAliases';

registerRepositoryAliases();

Container.set(CloudinaryImageRepositoryConfig, new CloudinaryImageRepositoryConfig(RUNNING_ENV));
Container.set(ScreenshotImageAssetsToken, createCloudinaryScreenshotImages(CLOUDINARY_CLOUD_NAME, RUNNING_ENV));
Container.set(MongodbSearchConnectionToken, createMongodbConnection);
Container.set({
  id: ProductContentSyncToken,
  factory: (container: ContainerInstance) => container.get(PostgresqlProductContentSync),
});
Container.set(ProductContentSyncRegistrarToken, { register: registerProductContentSync });
Container.set(BeginAlternativePresentationEditToken, async (tx: ProductSourceTransaction, productId: string) => {
  await lockProductSource(tx, productId);
  return async () => {
    await tx
      .update(products)
      .set({ presentationRevision: nextProductPresentationRevision })
      .where(eq(products.id, productId));
  };
});

registerLlmClient();
