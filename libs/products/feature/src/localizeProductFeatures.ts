import type { TranslationService } from '@darun/translation-domain';

export async function localizeProductFeatures<Feature extends { id: string; name: string; summary?: string | null }>(
  translationService: TranslationService,
  productId: string,
  locale: 'ko' | 'en',
  features: Feature[]
) {
  if (locale === 'ko') {
    return features;
  }

  try {
    const translatedFields = await translationService.getTranslations({
      entityType: 'ProductFeature',
      locale,
      entries: features.flatMap(feature => [
        { entityId: feature.id, field: 'name', koreanValue: feature.name },
        ...(typeof feature.summary === 'string'
          ? [{ entityId: feature.id, field: 'summary', koreanValue: feature.summary }]
          : []),
      ]),
    });

    return features.map(feature => ({
      ...feature,
      name: translatedFields.get(`${feature.id}:name`) ?? feature.name,
      summary:
        typeof feature.summary === 'string'
          ? (translatedFields.get(`${feature.id}:summary`) ?? feature.summary)
          : feature.summary,
    }));
  } catch (error) {
    console.error('Product feature translations lookup failed', productId, error);
    return features;
  }
}
