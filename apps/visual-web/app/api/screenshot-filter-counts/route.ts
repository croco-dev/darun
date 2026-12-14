import { gql } from '@apollo/client';
import { VisualScreenshotFilterAvailabilityDocument } from '@darun/provider-graphql';
import { windowCachedRoute } from '../../../features/layout/windowCachedRoute';
import { container } from '../../serverContainer';

// One count per filter value, read once per cache window, so values with no public screen can be left out.
// The aliases are `<filter param>_<value>`; keep them in step with the filter options.
gql`
  query VisualScreenshotFilterAvailability {
    all: visualScreenshots(displayableOnly: true, first: 1) {
      totalCount
    }
    platform_WEB: visualScreenshots(platform: WEB, displayableOnly: true, first: 1) {
      totalCount
    }
    platform_IOS: visualScreenshots(platform: IOS, displayableOnly: true, first: 1) {
      totalCount
    }
    platform_ANDROID: visualScreenshots(platform: ANDROID, displayableOnly: true, first: 1) {
      totalCount
    }
    screenType_HOME: visualScreenshots(screenType: HOME, displayableOnly: true, first: 1) {
      totalCount
    }
    screenType_ONBOARDING: visualScreenshots(screenType: ONBOARDING, displayableOnly: true, first: 1) {
      totalCount
    }
    screenType_SIGN_UP: visualScreenshots(screenType: SIGN_UP, displayableOnly: true, first: 1) {
      totalCount
    }
    screenType_SIGN_IN: visualScreenshots(screenType: SIGN_IN, displayableOnly: true, first: 1) {
      totalCount
    }
    screenType_SEARCH: visualScreenshots(screenType: SEARCH, displayableOnly: true, first: 1) {
      totalCount
    }
    screenType_LIST: visualScreenshots(screenType: LIST, displayableOnly: true, first: 1) {
      totalCount
    }
    screenType_DETAIL: visualScreenshots(screenType: DETAIL, displayableOnly: true, first: 1) {
      totalCount
    }
    screenType_CHECKOUT: visualScreenshots(screenType: CHECKOUT, displayableOnly: true, first: 1) {
      totalCount
    }
    screenType_SETTINGS: visualScreenshots(screenType: SETTINGS, displayableOnly: true, first: 1) {
      totalCount
    }
    screenType_OTHER: visualScreenshots(screenType: OTHER, displayableOnly: true, first: 1) {
      totalCount
    }
    element_AVATAR: visualScreenshots(uiElements: [AVATAR], displayableOnly: true, first: 1) {
      totalCount
    }
    element_BADGE: visualScreenshots(uiElements: [BADGE], displayableOnly: true, first: 1) {
      totalCount
    }
    element_BOTTOM_SHEET: visualScreenshots(uiElements: [BOTTOM_SHEET], displayableOnly: true, first: 1) {
      totalCount
    }
    element_BUTTON: visualScreenshots(uiElements: [BUTTON], displayableOnly: true, first: 1) {
      totalCount
    }
    element_CALENDAR: visualScreenshots(uiElements: [CALENDAR], displayableOnly: true, first: 1) {
      totalCount
    }
    element_CARD: visualScreenshots(uiElements: [CARD], displayableOnly: true, first: 1) {
      totalCount
    }
    element_CAROUSEL: visualScreenshots(uiElements: [CAROUSEL], displayableOnly: true, first: 1) {
      totalCount
    }
    element_DROPDOWN: visualScreenshots(uiElements: [DROPDOWN], displayableOnly: true, first: 1) {
      totalCount
    }
    element_INPUT: visualScreenshots(uiElements: [INPUT], displayableOnly: true, first: 1) {
      totalCount
    }
    element_LIST: visualScreenshots(uiElements: [LIST], displayableOnly: true, first: 1) {
      totalCount
    }
    element_MAP: visualScreenshots(uiElements: [MAP], displayableOnly: true, first: 1) {
      totalCount
    }
    element_MODAL: visualScreenshots(uiElements: [MODAL], displayableOnly: true, first: 1) {
      totalCount
    }
    element_NAVIGATION_BAR: visualScreenshots(uiElements: [NAVIGATION_BAR], displayableOnly: true, first: 1) {
      totalCount
    }
    element_PAGINATION: visualScreenshots(uiElements: [PAGINATION], displayableOnly: true, first: 1) {
      totalCount
    }
    element_PROGRESS: visualScreenshots(uiElements: [PROGRESS], displayableOnly: true, first: 1) {
      totalCount
    }
    element_SEARCH_BAR: visualScreenshots(uiElements: [SEARCH_BAR], displayableOnly: true, first: 1) {
      totalCount
    }
    element_STEPPER: visualScreenshots(uiElements: [STEPPER], displayableOnly: true, first: 1) {
      totalCount
    }
    element_TAB_BAR: visualScreenshots(uiElements: [TAB_BAR], displayableOnly: true, first: 1) {
      totalCount
    }
    element_TABLE: visualScreenshots(uiElements: [TABLE], displayableOnly: true, first: 1) {
      totalCount
    }
    element_TOGGLE: visualScreenshots(uiElements: [TOGGLE], displayableOnly: true, first: 1) {
      totalCount
    }
    capturePeriod_LAST_30_DAYS: visualScreenshots(capturePeriod: LAST_30_DAYS, displayableOnly: true, first: 1) {
      totalCount
    }
    capturePeriod_LAST_YEAR: visualScreenshots(capturePeriod: LAST_YEAR, displayableOnly: true, first: 1) {
      totalCount
    }
    capturePeriod_UNKNOWN: visualScreenshots(capturePeriod: UNKNOWN, displayableOnly: true, first: 1) {
      totalCount
    }
    screenLanguage_ko: visualScreenshots(screenLanguage: "ko", displayableOnly: true, first: 1) {
      totalCount
    }
    screenLanguage_en: visualScreenshots(screenLanguage: "en", displayableOnly: true, first: 1) {
      totalCount
    }
    screenLanguage_ja: visualScreenshots(screenLanguage: "ja", displayableOnly: true, first: 1) {
      totalCount
    }
    screenLanguage_zh: visualScreenshots(screenLanguage: "zh", displayableOnly: true, first: 1) {
      totalCount
    }
  }
`;

function hasTotalCount(value: unknown): value is { totalCount: number } {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'totalCount') === 'number';
}

async function loadScreenshotFilterCounts(): Promise<{ counts: Record<string, number> }> {
  const { data } = await container.serverApolloClient.query({
    query: VisualScreenshotFilterAvailabilityDocument,
    fetchPolicy: 'no-cache',
    context: { fetchOptions: { cache: 'no-store' } },
  });
  if (!data) throw new Error('Screenshot filter counts are missing');
  return {
    counts: Object.fromEntries(
      Object.entries(data).flatMap(([key, value]: [string, unknown]) =>
        hasTotalCount(value) ? [[key, value.totalCount] as const] : []
      )
    ),
  };
}

export const GET = windowCachedRoute('visual-screenshot-filter-counts', loadScreenshotFilterCounts);
