import { ApolloServerPlugin } from '@apollo/server';
import * as Sentry from '@sentry/node';
import {
  BREAK,
  getOperationAST,
  Kind,
  parse,
  print,
  visit,
  type DefinitionNode,
  type DocumentNode,
  type FragmentDefinitionNode,
  type FieldNode,
  type OperationDefinitionNode,
  type ValueNode,
} from 'graphql';

const SECRET_ARGUMENTS: Record<string, true> = { apiKey: true, braveApiKey: true, exclusionNote: true };
const SCREENSHOT_CAPTURE_INPUT_FIELDS = ['capturedOn', 'appVersion', 'screenLocale'];
const COMPARISON_CRITERION_INPUT_FIELDS = ['labelKo', 'labelEn', 'definitionKo', 'definitionEn'];
const PRIVATE_INPUT_FIELDS = new Map<string, readonly string[]>([
  ['adminCreateCategory', ['slug', 'labelKo', 'labelEn']],
  ['adminRenameCategory', ['labelKo', 'labelEn']],
  ['adminCreateComparisonCriterion', COMPARISON_CRITERION_INPUT_FIELDS],
  ['adminUpdateComparisonCriterion', COMPARISON_CRITERION_INPUT_FIELDS],
  ['recordAdminProductContentReview', ['memo', 'referenceUrl']],
  ['saveAdminProductTranslationOverride', ['value']],
  ['correctAdminCompany', ['memo', 'referenceUrl']],
  ['setAdminProductVisibility', ['reason', 'requestId']],
  ['createProductFlow', ['requestId']],
  ['setProductFeatureArchived', ['note']],
  ['updateManualAlternativeDescription', ['reasonKo', 'differenceKo', 'reasonEn', 'differenceEn']],
  ['replaceProductScreenshotImage', ['imageUrl', 'imageAlt']],
  ['updateScreenshotVisibleText', ['visibleText', 'writingExamples']],
  ['addProductScreenshot', SCREENSHOT_CAPTURE_INPUT_FIELDS],
  ['updateProductScreenshot', ['expectedImageUrl', ...SCREENSHOT_CAPTURE_INPUT_FIELDS]],
  ['createProduct', ['officialUrl']],
  ['requestProductFeatureResearch', ['officialUrl']],
  ['requestProductResearchSupplement', ['question']],
  ['submitMagazineQuestion', ['question', 'requestId']],
  ['reviewMagazineQuestion', ['publicQuestion', 'answerSlug']],
  ['editMagazine', ['content', 'usageRecord', 'citations', 'prerequisites']],
  ['generateProductDescriptionFromEvidence', ['evidenceIds']],
]);
const PRIVATE_IDENTIFIER_ARGUMENTS = new Map([
  ['magazineTranslationFreshness', new Set(['entityIds'])],
  ['reviewMagazine', new Set(['id'])],
  ['unpublishVisualGuide', new Set(['slug'])],
  ['reorderProductScreenshots', new Set(['productId', 'orderedIds', 'expectedOrderIds', 'expectedCoverId'])],
  ['updateProductCategories', new Set(['productId', 'categoryIds', 'expectedCategoryIds'])],
]);
const IDENTIFIER_REDACTION_COUNT_BUDGET = 256;
const IDENTIFIER_REDACTION_CHARACTER_BUDGET = 8192;
const GUIDE_DRAFT_REDACTION_NODE_BUDGET = 512;
const GUIDE_DRAFT_REDACTION_CHARACTER_BUDGET = 70_000;
const GUIDE_DRAFT_REDACTION_VALUE_BUDGET = 4_000;
// Admin list cursors carry row ids and guide slugs in their signed payload.
const ADMIN_PAGE_CURSOR_FIELDS = new Set([
  'translationJobPage',
  'productDescriptionJobPage',
  'adminProducts',
  'adminCompanies',
  'adminMagazines',
  'adminVisualGuideSummaries',
  'adminProductContentReviews',
]);
const REDACTED = '[REDACTED]';
// Sentry names its protocol identity fields exactly where it uses them, so
// redaction knows them by path instead of by leaf key: `event.type`, the trace
// context's ids, each span's ids, and the exception class. An input key spelled
// the same way elsewhere gets no identity for free.
const TRACE_IDENTITY_KEYS: Record<string, true> = {
  trace_id: true,
  span_id: true,
  parent_span_id: true,
};
// Attribute keys the OpenTelemetry HTTP instrumentation derives from Cookie or
// Set-Cookie headers embed the cookie name, which is user input.
const SPAN_COOKIE_ATTRIBUTE_PREFIXES = ['http.request.header.cookie.', 'http.request.header.set_cookie.'];

const createIdentifierRedactionBudget = () => ({
  ids: 0,
  characters: 0,
  guideDraftNodes: 0,
  guideDraftCharacters: 0,
  exceeded: false,
  integers: new Set<number>(),
});

function collectActiveDefinitions(document: DocumentNode, operationName: string) {
  const active = new Set<DefinitionNode>();
  const operation = getOperationAST(document, operationName);
  if (!operation) return active;

  const fragments = new Map<string, FragmentDefinitionNode>();
  for (const definition of document.definitions) {
    if (definition.kind === Kind.FRAGMENT_DEFINITION) fragments.set(definition.name.value, definition);
  }

  active.add(operation);
  // Set iteration includes fragments inserted while visiting earlier definitions.
  for (const definition of active) {
    visit(definition, {
      FragmentSpread(node) {
        const fragment = fragments.get(node.name.value);
        if (fragment) active.add(fragment);
      },
    });
  }
  return active;
}

function redactSensitiveArguments(
  document: DocumentNode,
  variables: Record<string, unknown> | undefined,
  identifierBudget: ReturnType<typeof createIdentifierRedactionBudget>,
  operationName?: string
) {
  let activeDefinitions: Set<DefinitionNode> | undefined;
  const secretVariables = new Set<string>();
  const privateInputVariables = new Map<string, Set<string>>();
  const trimmedFieldVariables = new Set<string>();
  const lookupUrlVariables = new Set<string>();
  const boundedIdentifierVariables = new Set<string>();
  const boundedSynonymVariables = new Set<string>();
  const guideDraftVariables = new Set<string>();
  const secrets = new Set<string>();
  const propertyNames = new Set<string>();
  const collectSecret = (value: unknown) => {
    if (typeof value === 'string' && value) {
      secrets.add(value);
      secrets.add(JSON.stringify(value).slice(1, -1));
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      secrets.add(String(value));
    } else if (value && typeof value === 'object') {
      // Object keys belong to rejected input echoes, not the SDK's protocol vocabulary.
      for (const [key, nestedValue] of Object.entries(value)) {
        if (!Array.isArray(value)) collectPropertyName(key);
        collectSecret(nestedValue);
      }
    }
  };
  const collectPropertyName = (name: string) => {
    if (!name) return;
    propertyNames.add(name);
    propertyNames.add(JSON.stringify(name).slice(1, -1));
  };
  const collectBoundedIdentifier = (value: unknown): void => {
    if (identifierBudget.exceeded) return;
    const ids = Array.isArray(value) ? value : [value];
    identifierBudget.ids += ids.length;
    if (identifierBudget.ids > IDENTIFIER_REDACTION_COUNT_BUDGET) {
      identifierBudget.exceeded = true;
      return;
    }
    for (const raw of ids) {
      const id = typeof raw === 'number' && Number.isInteger(raw) ? String(raw) : raw;
      if (typeof id !== 'string') {
        if (id != null) {
          identifierBudget.exceeded = true;
          return;
        }
        continue;
      }
      identifierBudget.characters += id.length;
      if (identifierBudget.characters > IDENTIFIER_REDACTION_CHARACTER_BUDGET) {
        identifierBudget.exceeded = true;
        return;
      }
      if (typeof raw === 'number') identifierBudget.integers.add(raw);
      collectSecret(id);
    }
  };
  const collectBoundedText = (value: unknown) => {
    collectBoundedIdentifier(value);
    if (identifierBudget.exceeded) return;
    for (const item of Array.isArray(value) ? value : [value]) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (trimmed !== item) collectBoundedIdentifier(trimmed);
    }
  };
  // Literal collection walks the original value node: the JS object conversion
  // collapses duplicate ObjectFields to their last value, drops nested Variable
  // fields entirely, and would lose the earlier secret before redaction runs.
  const collectLiteralOccurrences = (
    value: ValueNode,
    collectValue = collectSecret,
    boundedIdentifiers = false,
    collectVariables = true
  ) => {
    visit(value, {
      ObjectValue() {
        if (!boundedIdentifiers) return;
        identifierBudget.exceeded = true;
        return false;
      },
      ObjectField(node) {
        collectPropertyName(node.name.value);
      },
      StringValue(node) {
        collectValue(node.value);
      },
      EnumValue(node) {
        collectValue(node.value);
      },
      IntValue(node) {
        if (!boundedIdentifiers) return;
        collectValue(node.value);
        const integer = Number(node.value);
        if (Number.isSafeInteger(integer) && !identifierBudget.exceeded) {
          identifierBudget.integers.add(integer);
        }
      },
      FloatValue() {
        if (boundedIdentifiers) identifierBudget.exceeded = true;
      },
      BooleanValue() {
        if (boundedIdentifiers) identifierBudget.exceeded = true;
      },
      Variable(node) {
        (boundedIdentifiers ? boundedIdentifierVariables : secretVariables).add(node.name.value);
        if (collectValue === collectBoundedText) boundedSynonymVariables.add(node.name.value);
        if (collectVariables) collectValue(variables?.[node.name.value]);
      },
    });
  };
  const collectTrimmedValue = (value: unknown) => {
    collectSecret(value);
    if (typeof value === 'string') collectSecret(value.trim());
  };
  const reserveGuideDraftPart = (characters: number) => {
    if (identifierBudget.exceeded) return false;
    identifierBudget.guideDraftNodes += 1;
    identifierBudget.guideDraftCharacters += characters;
    identifierBudget.exceeded =
      identifierBudget.guideDraftNodes > GUIDE_DRAFT_REDACTION_NODE_BUDGET ||
      identifierBudget.guideDraftCharacters > GUIDE_DRAFT_REDACTION_CHARACTER_BUDGET ||
      characters > GUIDE_DRAFT_REDACTION_VALUE_BUDGET;
    return !identifierBudget.exceeded;
  };
  const collectGuideDraftInput = (value: unknown) => {
    if (!reserveGuideDraftPart(typeof value === 'string' ? value.length : 0)) return;
    if (typeof value === 'string') {
      collectTrimmedValue(value);
    } else if (value && typeof value === 'object') {
      for (const key in value) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
        if (!reserveGuideDraftPart(key.length)) return;
        if (!Array.isArray(value)) collectPropertyName(key);
        collectGuideDraftInput((value as Record<string, unknown>)[key]);
      }
    }
  };
  const collectGuideDraftLiteral = (value: ValueNode) => {
    visit(value, {
      enter(node) {
        const text = 'value' in node && typeof node.value === 'string' ? node.value : '';
        const characters = node.kind === Kind.OBJECT_FIELD ? node.name.value.length : text.length;
        if (!reserveGuideDraftPart(characters)) return BREAK;
        if (node.kind === Kind.OBJECT_FIELD) collectPropertyName(node.name.value);
        if (node.kind === Kind.STRING || node.kind === Kind.ENUM) collectTrimmedValue(node.value);
        if (node.kind === Kind.VARIABLE) {
          const name = node.name.value;
          secretVariables.add(name);
          guideDraftVariables.add(name);
          collectGuideDraftInput(variables?.[name]);
          if (identifierBudget.exceeded) return BREAK;
        }
      },
    });
  };
  const collectLookupUrl = (value: unknown) => {
    collectBoundedText(value);
    if (identifierBudget.exceeded || typeof value !== 'string') return;
    const address = value.split('#', 1)[0]?.trim();
    if (address && address !== value.trim()) collectBoundedIdentifier(address);
  };
  const collectPrivateInputField = (name: string, value: unknown) => {
    if (name === 'evidenceIds') {
      if (value != null) collectBoundedIdentifier(value);
    } else if (name === 'terms') {
      if (value != null) collectBoundedText(value);
    } else {
      collectTrimmedValue(value);
    }
  };
  const collectPrivateInput = (value: unknown, fields: readonly string[]) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      if (fields.includes('evidenceIds') || fields.includes('terms')) {
        if (value != null && value !== REDACTED) identifierBudget.exceeded = true;
      } else {
        collectSecret(value);
      }
      return;
    }
    const input = value as Record<string, unknown>;
    for (const name of fields) collectPrivateInputField(name, input[name]);
  };
  const collectPrivateLiteral = (value: ValueNode, fields: ReadonlySet<string>) => {
    if (value.kind !== Kind.OBJECT) {
      if (fields.has('evidenceIds') || fields.has('terms')) {
        const privateSynonymDraftIsNull = fields.has('terms') && value.kind === Kind.NULL;
        if (!privateSynonymDraftIsNull && (value.kind !== Kind.STRING || value.value !== REDACTED)) {
          identifierBudget.exceeded = true;
        }
      } else {
        collectLiteralOccurrences(value);
      }
      return;
    }
    for (const field of value.fields) {
      if (!fields.has(field.name.value)) continue;
      if (field.name.value === 'evidenceIds') {
        collectLiteralOccurrences(field.value, collectBoundedIdentifier, true);
      } else if (field.name.value === 'terms') {
        collectLiteralOccurrences(field.value, collectBoundedText, true);
      } else {
        if (field.value.kind === Kind.VARIABLE) trimmedFieldVariables.add(field.value.name.value);
        collectLiteralOccurrences(field.value, collectTrimmedValue);
      }
    }
  };
  const collectArgumentVariable = (name: string, privateFields: readonly string[] | undefined, lookupUrl: boolean) => {
    secretVariables.add(name);
    const value = variables?.[name];
    if (privateFields) {
      privateInputVariables.set(name, new Set([...(privateInputVariables.get(name) ?? []), ...privateFields]));
      collectPrivateInput(value, privateFields);
      return;
    }
    if (lookupUrl) {
      lookupUrlVariables.add(name);
      collectLookupUrl(value);
      return;
    }
    collectSecret(value);
  };
  let redactedDocument = visit(document, {
    Argument(node, _key, _parent, _path, ancestors) {
      const field = ancestors[ancestors.length - 1];
      const fieldName = field && 'kind' in field && field.kind === Kind.FIELD ? field.name.value : undefined;
      const privateJobCursor = node.name.value === 'after' && fieldName && ADMIN_PAGE_CURSOR_FIELDS.has(fieldName);
      const privateSynonymDraft =
        node.name.value === 'draft' &&
        (fieldName === 'saveAdminSearchSynonymGroup' || fieldName === 'adminSearchSynonymPreview');
      const privateSearchText =
        (fieldName === 'shortlist' && node.name.value === 'shareToken') ||
        (fieldName === 'addShortlistItem' && ['shareToken', 'shortlistReason', 'slug'].includes(node.name.value)) ||
        (fieldName === 'createShortlist' && node.name.value === 'slugs') ||
        (fieldName === 'searchProducts' &&
          node.name.value === 'query' &&
          getOperationAST(document, operationName)?.name?.value === 'SearchCandidateProducts') ||
        (node.name.value === 'queries' && fieldName === 'adminSearchSynonymPreview') ||
        (fieldName === 'saveSearchCandidate' && (node.name.value === 'term' || node.name.value === 'phrases'));
      const privateEditorialDraft =
        node.name.value === 'draft' && (fieldName === 'saveVisualGuide' || fieldName === 'saveScreenshotComparison');
      const privateInputFields =
        node.name.value === 'input' && fieldName ? PRIVATE_INPUT_FIELDS.get(fieldName) : undefined;
      const privateFields = privateSynonymDraft ? ['terms'] : privateInputFields;
      const privateMutationInput =
        (node.name.value === 'input' && fieldName === 'saveAdminProductUsageConditions') ||
        (node.name.value === 'notice' && fieldName === 'publishAdminProductDiscontinuationNotice');
      const lookupUrl =
        (node.name.value === 'officialUrl' && fieldName === 'existingProductCandidates') ||
        (node.name.value === 'url' && (fieldName === 'productsByOfficialUrl' || fieldName === 'suggestOfficialUrl'));
      const privateIdentifier = fieldName && PRIVATE_IDENTIFIER_ARGUMENTS.get(fieldName)?.has(node.name.value);
      const privateGuideSlug =
        (fieldName === 'adminVisualGuide' && node.name.value === 'slug') ||
        (fieldName === 'adminVisualGuides' && node.name.value === 'after');
      const privateIdentifiers = privateIdentifier || privateGuideSlug;
      if (
        !privateJobCursor &&
        !privateFields &&
        !privateMutationInput &&
        !lookupUrl &&
        !privateIdentifiers &&
        !privateSearchText &&
        !privateEditorialDraft &&
        !Object.prototype.hasOwnProperty.call(SECRET_ARGUMENTS, node.name.value)
      )
        return;
      if (privateSearchText) {
        collectLiteralOccurrences(node.value, collectBoundedText, true);
      } else if (privateIdentifiers) {
        const active = operationName ? (activeDefinitions ??= collectActiveDefinitions(document, operationName)) : null;
        const inActiveOperation =
          !active || ancestors.some(ancestor => 'kind' in ancestor && active.has(ancestor as DefinitionNode));
        collectLiteralOccurrences(node.value, collectBoundedIdentifier, true, inActiveOperation);
      } else if (privateEditorialDraft) {
        collectGuideDraftLiteral(node.value);
      } else if (node.value.kind === Kind.VARIABLE) {
        collectArgumentVariable(node.value.name.value, privateFields, lookupUrl);
      } else if (privateFields) {
        collectPrivateLiteral(node.value, new Set(privateFields));
      } else {
        collectLiteralOccurrences(node.value, lookupUrl ? collectLookupUrl : collectSecret, lookupUrl);
      }
      return { ...node, value: { kind: Kind.STRING, value: REDACTED } };
    },
  });
  redactedDocument = visit(redactedDocument, {
    VariableDefinition(node) {
      const name = node.variable.name.value;
      const isSecret = secretVariables.has(name);
      const isBoundedIdentifier = boundedIdentifierVariables.has(name);
      if ((!isSecret && !isBoundedIdentifier) || !node.defaultValue) return;
      const privateFields = privateInputVariables.get(name);
      let type = node.type;
      while (type.kind !== Kind.NAMED_TYPE) type = type.type;
      // A variable used for identifiers remains bounded when reading its default.
      if (
        isBoundedIdentifier &&
        (type.name.value === 'ID' ||
          node.type.kind === Kind.LIST_TYPE ||
          (node.type.kind === Kind.NON_NULL_TYPE && node.type.type.kind === Kind.LIST_TYPE) ||
          !isSecret)
      ) {
        const collect = boundedSynonymVariables.has(name) ? collectBoundedText : collectBoundedIdentifier;
        collectLiteralOccurrences(node.defaultValue, collect, true);
      } else if (guideDraftVariables.has(name)) {
        collectGuideDraftLiteral(node.defaultValue);
      } else if (privateFields) {
        collectPrivateLiteral(node.defaultValue, privateFields);
      } else {
        const collectFieldValue = trimmedFieldVariables.has(name) ? collectTrimmedValue : collectSecret;
        const collect = lookupUrlVariables.has(name) ? collectLookupUrl : collectFieldValue;
        collectLiteralOccurrences(node.defaultValue, collect, lookupUrlVariables.has(name));
      }
      return { ...node, defaultValue: { kind: Kind.STRING, value: REDACTED } };
    },
  });
  const redactedVariables = variables ? { ...variables } : undefined;
  for (const name of [...secretVariables, ...boundedIdentifierVariables]) {
    if (redactedVariables && name in redactedVariables) redactedVariables[name] = REDACTED;
  }
  return {
    query: identifierBudget.exceeded ? '' : print(redactedDocument),
    variables: redactedVariables,
    secrets,
    propertyNames,
  };
}

function createCredentialRedactors(secrets: ReadonlySet<string>, propertyNames: ReadonlySet<string>) {
  const encodedSecrets = new Map<string, boolean>();
  for (const secret of [...propertyNames, ...secrets]) {
    const inputOnly = !secrets.has(secret);
    encodedSecrets.set(secret, inputOnly);
    encodedSecrets.set(new URLSearchParams({ value: secret }).toString().slice('value='.length), inputOnly);
    try {
      encodedSecrets.set(encodeURI(secret), inputOnly);
      encodedSecrets.set(encodeURIComponent(secret), inputOnly);
    } catch {
      // Lone UTF-16 surrogates have no URI encoding; their original/JSON forms are still redacted.
    }
  }
  const patterns = [...encodedSecrets]
    .sort(([a], [b]) => b.length - a.length)
    .map(([secret, inputOnly]) => {
      const escaped = secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Percent hex digits are case-insensitive, but credential characters are not.
      return {
        inputOnly,
        pattern: new RegExp(
          escaped.replace(/%[\dA-Fa-f]{2}/g, octet =>
            octet
              .split('')
              .map(char => (/[A-Fa-f]/.test(char) ? `[${char.toLowerCase()}${char.toUpperCase()}]` : char))
              .join('')
          ),
          'g'
        ),
      };
    });
  const redactText = (value: string, input = false) => {
    for (const { pattern, inputOnly } of patterns) {
      if (input || !inputOnly) value = value.replace(pattern, REDACTED);
    }
    return value;
  };
  // Whole-key comparison folds only percent hex digits to one case; real
  // letters keep their case, so `providerCredential` stays distinct from
  // `ProviderCredential` and unrelated keys stay unredacted.
  const foldPercentHex = (key: string) => key.replace(/%[\dA-Fa-f]{2}/g, octet => octet.toLowerCase());
  const wholeKeySecrets = new Set([...encodedSecrets.keys()].map(foldPercentHex));
  // Actual secret values are sensitive even inside a longer key. Property
  // names only match whole keys, so short rejected names such as `id` do not
  // corrupt unrelated GraphQL variables such as `providerCredential`.
  const redactKey = (key: string) => {
    if (wholeKeySecrets.has(foldPercentHex(key))) return REDACTED;
    for (const { pattern, inputOnly } of patterns) {
      if (!inputOnly) key = key.replace(pattern, REDACTED);
    }
    return key;
  };
  // Sentry lowercases cookie names and maps hyphens to underscores when it
  // embeds them in span attribute keys. These variants belong only to that
  // suffix boundary, never to general secret matching or input bag keys.
  const cookieNamePatterns = [
    ...patterns.map(({ pattern }) => pattern.source),
    ...[...encodedSecrets.keys()].map(secret =>
      secret
        .toLowerCase()
        .replace(/-/g, '_')
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    ),
  ].sort((a, b) => b.length - a.length);
  const cookieNamePattern = cookieNamePatterns.length ? new RegExp(cookieNamePatterns.join('|'), 'g') : undefined;
  const redactSpanCookieName = (name: string) => (cookieNamePattern ? name.replace(cookieNamePattern, REDACTED) : name);
  return { redactText, redactKey, redactSpanCookieName };
}

/** Keep SDK protocol identity separate from free-form request, error and log copies. */
function redactCredentialEvent<T extends Sentry.Event>(
  event: T,
  redactText: (value: string, input?: boolean) => string,
  redactKey: (key: string) => string,
  redactSpanCookieName: (name: string) => string,
  screenshotOrderIntegers: ReadonlySet<number>,
  transactionHeader = event.request?.headers?.['x-transaction-id'] ??
    event.sdkProcessingMetadata?.normalizedRequest?.headers?.['x-transaction-id']
): T {
  const redacted: T = JSON.parse(JSON.stringify(event));
  // Strings are treated by where they live, not by how their key is spelled:
  // - value copies keep secret *values* out but preserve ContextLines source
  //   context, protocol keys and fixed diagnostic vocabulary;
  // - input copies additionally remove rejected property names from echoed
  //   text and whole bag keys, and secret values from any part of bag keys;
  // - request copies preserve header names while sanitizing header values and
  //   cookie names/values, which are user input.
  const walkValue = (value: unknown): unknown => {
    if (typeof value === 'string') return redactText(value);
    if (Array.isArray(value)) return value.map(walkValue);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, walkValue(nested)]));
    }
    return value;
  };
  const walkInput = (value: unknown, consoleDiagnostic = false): unknown => {
    if (typeof value === 'string') return redactText(value, true);
    if (typeof value === 'number' && screenshotOrderIntegers.has(value)) return REDACTED;
    if (Array.isArray(value)) return value.map(nested => walkInput(nested, consoleDiagnostic));
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, nested]) => [
          redactKey(key),
          // The GraphQL console diagnostic's stack-derived callSite is not an
          // input echo: preserve /graphql/type/scalars.js when `type` is a
          // rejected property name, but still remove actual secret values.
          consoleDiagnostic && key === 'callSite' && typeof nested === 'string'
            ? redactText(nested)
            : walkInput(nested, consoleDiagnostic),
        ])
      );
    }
    return value;
  };
  const walkSpanData = (value: unknown): unknown => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return walkValue(value);
    return Object.fromEntries(
      Object.entries(value).map(([attribute, nested]) => {
        for (const prefix of SPAN_COOKIE_ATTRIBUTE_PREFIXES) {
          if (attribute.startsWith(prefix)) {
            return [`${prefix}${redactSpanCookieName(attribute.slice(prefix.length))}`, walkInput(nested)];
          }
        }
        // Preserve fixed method/path diagnostics even when rejected property
        // names collide, but URL searches/fragments are always input copies.
        if (
          typeof nested === 'string' &&
          (attribute === 'http.method' ||
            attribute === 'http.target' ||
            attribute === 'http.url' ||
            attribute === 'http.route')
        ) {
          if (attribute === 'http.target' || attribute === 'http.url') nested = nested.split(/[?#]/)[0];
          return [attribute, redactText(nested)];
        }
        return [attribute, walkInput(nested)];
      })
    );
  };
  const redactRequest = (request: Sentry.Event['request']): void => {
    if (!request) return;
    if (request.headers) {
      for (const [name, header] of Object.entries(request.headers)) {
        if (typeof header === 'string') request.headers[name] = redactText(header, true);
      }
    }
    if (request.cookies) {
      request.cookies = Object.fromEntries(
        Object.entries(request.cookies).map(([name, cookie]) => [redactText(name, true), walkInput(cookie)])
      ) as typeof request.cookies;
    }
    for (const key of Object.keys(request) as (keyof typeof request)[]) {
      if (key === 'headers' || key === 'cookies') continue;
      request[key] = walkValue(request[key]) as never;
    }
  };

  if (redacted.contexts) {
    const exceptionTypes = new Set(redacted.exception?.values?.map(exception => exception.type));
    for (const name of Object.keys(redacted.contexts)) {
      if (name === 'trace') continue;
      // ExtraErrorData copies each error's own properties under its class name.
      // Other SDK contexts keep fixed property names, even when a rejected
      // credential object happens to use `name` or `version` as a property.
      redacted.contexts[name] = (
        exceptionTypes.has(name) ? walkInput(redacted.contexts[name]) : walkValue(redacted.contexts[name])
      ) as (typeof redacted.contexts)[string];
    }
    const trace = redacted.contexts.trace;
    if (trace) {
      for (const key of Object.keys(trace) as (keyof typeof trace)[]) {
        if (Object.prototype.hasOwnProperty.call(TRACE_IDENTITY_KEYS, key)) continue;
        trace[key] = (key === 'data' ? walkSpanData(trace[key]) : walkValue(trace[key])) as never;
      }
    }
  }
  if (redacted.extra) redacted.extra = walkInput(redacted.extra) as typeof redacted.extra;
  // Apollo names error events from this header, even after one operation's
  // processor has partially redacted it. The final hook must apply the whole
  // batch's credentials again. Real incoming transactions are named from the
  // request line by the SDK's http.server instrumentation, never from this
  // header, so an identical string is still the route diagnostic — while
  // transactions without that trace op keep the header-copy policy.
  if (
    typeof redacted.transaction === 'string' &&
    transactionHeader &&
    !(redacted.type === 'transaction' && redacted.contexts?.trace?.op === 'http.server') &&
    (redacted.type !== 'transaction' || redacted.transaction === transactionHeader)
  ) {
    redacted.transaction = redactText(redacted.transaction, true);
  }
  if (typeof redacted.message === 'string') redacted.message = redactText(redacted.message, true);
  for (const exception of redacted.exception?.values ?? []) {
    if (exception.value) exception.value = redactText(exception.value, true);
    for (const key of Object.keys(exception) as (keyof typeof exception)[]) {
      if (key === 'type' || key === 'value') continue;
      exception[key] = walkValue(exception[key]) as never;
    }
  }
  for (const breadcrumb of redacted.breadcrumbs ?? []) {
    if (breadcrumb.message) breadcrumb.message = redactText(breadcrumb.message, true);
    if (breadcrumb.data) {
      const consoleDiagnostic =
        breadcrumb.category === 'console' && breadcrumb.data.arguments?.[0] === '[GraphQL Error]';
      breadcrumb.data = walkInput(breadcrumb.data, consoleDiagnostic) as typeof breadcrumb.data;
    }
    for (const key of Object.keys(breadcrumb) as (keyof typeof breadcrumb)[]) {
      if (key === 'message' || key === 'data') continue;
      breadcrumb[key] = walkValue(breadcrumb[key]) as never;
    }
  }
  for (const span of redacted.spans ?? []) {
    for (const key of Object.keys(span) as (keyof typeof span)[]) {
      if (Object.prototype.hasOwnProperty.call(TRACE_IDENTITY_KEYS, key)) continue;
      span[key] = (key === 'data' ? walkSpanData(span[key]) : walkValue(span[key])) as never;
    }
  }
  redactRequest(redacted.request);
  if (redacted.sdkProcessingMetadata) {
    const metadata = redacted.sdkProcessingMetadata;
    for (const key of Object.keys(metadata) as (keyof typeof metadata)[]) {
      if (key === 'normalizedRequest') redactRequest(metadata.normalizedRequest);
      else metadata[key] = walkValue(metadata[key]) as never;
    }
  }
  for (const key of Object.keys(redacted) as (keyof T)[]) {
    if (
      key === 'event_id' ||
      key === 'type' ||
      key === 'environment' ||
      key === 'release' ||
      key === 'contexts' ||
      key === 'extra' ||
      key === 'message' ||
      key === 'exception' ||
      key === 'breadcrumbs' ||
      key === 'spans' ||
      key === 'request' ||
      key === 'sdkProcessingMetadata'
    ) {
      continue;
    }
    redacted[key] = walkValue(redacted[key]) as never;
  }
  return redacted;
}

/** Final egress policy for both error events and real HTTP transactions (including their spans). */
function redactSentryRequestCredentials<T extends Sentry.Event>(event: T): T | null {
  // Captured scopes are consumed by the SDK before these hooks. They are not
  // envelope fields and may contain cyclic client/span state; never traverse them.
  const sendingEvent = { ...event, sdkProcessingMetadata: { ...event.sdkProcessingMetadata } };
  delete sendingEvent.sdkProcessingMetadata.capturedSpanScope;
  delete sendingEvent.sdkProcessingMetadata.capturedSpanIsolationScope;
  const secrets = new Set<string>();
  const propertyNames = new Set<string>();
  const identifierBudget = createIdentifierRedactionBudget();
  const visitedOperations = new WeakSet<object>();
  const collectOperation = (body: unknown): void => {
    if (identifierBudget.exceeded) return;
    if (Array.isArray(body)) {
      for (const operation of body) {
        collectOperation(operation);
        if (identifierBudget.exceeded) break;
      }
      return;
    }
    if (!body || typeof body !== 'object' || !('query' in body) || typeof body.query !== 'string') return;
    if (visitedOperations.has(body)) return;
    visitedOperations.add(body);
    const variables =
      'variables' in body && body.variables && typeof body.variables === 'object'
        ? (body.variables as Record<string, unknown>)
        : undefined;
    try {
      const operationName =
        'operationName' in body && typeof body.operationName === 'string' ? body.operationName : undefined;
      const redacted = redactSensitiveArguments(parse(body.query), variables, identifierBudget, operationName);
      if (identifierBudget.exceeded) return;
      for (const secret of redacted.secrets) secrets.add(secret);
      for (const name of redacted.propertyNames) propertyNames.add(name);
    } catch {
      // Invalid documents are not executable; raw request bodies and searches are still removed below.
    }
  };
  const collectSearch = (search: string) => {
    const params = new URLSearchParams(search);
    const query = params.get('query');
    if (!query) return;
    let variables: unknown;
    try {
      variables = JSON.parse(params.get('variables') ?? 'null');
    } catch {
      // Apollo rejects malformed variables; the original search is never sent.
    }
    collectOperation({ query, variables, operationName: params.get('operationName') });
  };
  const collect = (value: unknown): void => {
    if (identifierBudget.exceeded) return;
    if (typeof value === 'string') {
      if (/^\s*[\[{]/.test(value)) {
        try {
          collectOperation(JSON.parse(value));
        } catch {
          // Not a JSON request body.
        }
      }
      const searchStart = value.indexOf('?');
      if (searchStart >= 0) collectSearch(value.slice(searchStart + 1).split('#')[0]);
      else if (/(?:^|&)query=/.test(value)) collectSearch(value);
    } else if (value && typeof value === 'object') {
      collectOperation(value);
      for (const nested of Object.values(value)) collect(nested);
    }
  };
  // RequestData and the SDK metadata may each hold a copy; spans can also carry a GET URL.
  collect(sendingEvent);
  // Dropping the event also drops copies of the input embedded in exception or SDK data.
  if (identifierBudget.exceeded) return null;
  const { redactText, redactKey, redactSpanCookieName } = createCredentialRedactors(secrets, propertyNames);
  const redactEgressText = (value: string, input = false) => {
    const redacted = redactText(value, input);
    // Strip copied GraphQL URL searches only at egress, after scoped processors can redact whole values.
    const searchStart = value.indexOf('?');
    if (searchStart >= 0 && new URLSearchParams(value.slice(searchStart + 1)).has('query')) {
      const prefix = redactText(value.slice(0, searchStart), input);
      // A private value can span '?'. Keep the prefix only if full-value redaction kept that boundary.
      return redacted.startsWith(`${prefix}?`) ? prefix : REDACTED;
    }
    return /(?:^|&)query=/.test(value) ? REDACTED : redacted;
  };
  const redacted = redactCredentialEvent(
    sendingEvent,
    redactEgressText,
    redactKey,
    redactSpanCookieName,
    identifierBudget.integers
  );
  for (const request of [redacted.request, redacted.sdkProcessingMetadata?.normalizedRequest]) {
    if (!request) continue;
    delete request.data;
    delete request.query_string;
    if (request.url) request.url = request.url.split(/[?#]/)[0];
  }
  return redacted;
}

export const sentryRequestRedaction = {
  beforeSend: redactSentryRequestCredentials,
  beforeSendTransaction: redactSentryRequestCredentials,
};

const KEYBOARD_CORRECTION_OPERATION = 'SearchProductNamesForKeyboardCorrection';

const KEYBOARD_CORRECTION_VARIABLES: Readonly<Record<string, string>> = { query: 'candidate', locale: 'locale' };

function readsOnlyKeyboardCorrectionVariables(field: FieldNode): boolean {
  const args = field.arguments ?? [];
  return (
    args.some(argument => argument.name.value === 'query') &&
    args.every(
      ({ name, value }) =>
        value.kind === Kind.VARIABLE && value.name.value === KEYBOARD_CORRECTION_VARIABLES[name.value]
    )
  );
}

function isKeyboardCorrectionLookup(operation: OperationDefinitionNode): boolean {
  const selections = operation.selectionSet.selections;
  const [field] = selections;
  if (
    operation.operation !== 'query' ||
    operation.name?.value !== KEYBOARD_CORRECTION_OPERATION ||
    operation.directives?.length ||
    selections.length !== 1 ||
    field?.kind !== Kind.FIELD ||
    field.name.value !== 'searchProducts' ||
    field.alias ||
    field.directives?.length ||
    !readsOnlyKeyboardCorrectionVariables(field)
  ) {
    return false;
  }

  const names = new Set<string>();
  for (const child of field.selectionSet?.selections ?? []) {
    if (
      child.kind !== Kind.FIELD ||
      child.alias ||
      child.arguments?.length ||
      child.directives?.length ||
      child.selectionSet
    ) {
      return false;
    }
    if (!['id', 'name', '__typename'].includes(child.name.value)) return false;
    names.add(child.name.value);
  }
  return names.has('id') && names.has('name');
}

export const createSentryApolloLogPlugin = ({
  ignoredDomainErrorCodes = [],
}: {
  ignoredDomainErrorCodes?: readonly string[];
} = {}): ApolloServerPlugin => ({
  requestDidStart: async () => ({
    didEncounterErrors: async ctx => {
      if (!ctx.operation || !ctx.document) {
        return;
      }

      const reportableErrors = ctx.errors.filter(error => {
        const original = error.originalError;
        const code = original && 'code' in original ? original.code : undefined;
        return typeof code !== 'string' || !ignoredDomainErrorCodes.includes(code);
      });
      if (!reportableErrors.length) return;

      if (isKeyboardCorrectionLookup(ctx.operation)) {
        Sentry.withScope(scope => {
          scope.setTag('kind', 'query');
          scope.setTag('operation', KEYBOARD_CORRECTION_OPERATION);
          scope.setExtras({ query: null, variables: null });
          Sentry.captureException(new Error('Keyboard correction search failed'));
        });
        return;
      }

      // Use Apollo's parsed document, not variable names or field aliases supplied by clients.
      const identifierBudget = createIdentifierRedactionBudget();
      const redacted = redactSensitiveArguments(
        ctx.document,
        ctx.request.variables,
        identifierBudget,
        ctx.operation.name?.value
      );
      if (identifierBudget.exceeded) return;
      const { redactText, redactKey, redactSpanCookieName } = createCredentialRedactors(
        redacted.secrets,
        redacted.propertyNames
      );

      for (const err of reportableErrors) {
        // Add scoped report details and send to Sentry
        Sentry.withScope(scope => {
          // Annotate whether failing operation was query/mutation/subscription
          scope.setTag('kind', ctx.operation?.operation);

          scope.setExtra('query', redacted.query);
          scope.setExtra('variables', redacted.variables);

          // Protect operation diagnostics here; leave request copies intact until the
          // common egress policy has identified credentials from the entire batch.
          const transactionId = ctx.request.http?.headers.get('x-transaction-id');
          scope.addEventProcessor(event => {
            const { request, sdkProcessingMetadata, ...diagnostics } = event;
            const redactedEvent = redactCredentialEvent(
              diagnostics,
              redactText,
              redactKey,
              redactSpanCookieName,
              identifierBudget.integers,
              transactionId
            );
            return { ...redactedEvent, request, sdkProcessingMetadata };
          });

          if ('path' in err) {
            // We can also add the path as breadcrumb
            scope.addBreadcrumb({
              category: 'query-path',
              message: err.path?.join(' > '),
              level: 'debug',
            });
          }

          if (transactionId) {
            scope.setTransactionName(transactionId);
          }

          // Redact before the SDK parses the stack: a multiline property name can
          // otherwise become a frame whose function/filename is only part of the secret.
          // Leave Apollo's original error and its public response untouched.
          if (redacted.secrets.size > 0 || redacted.propertyNames.size > 0) {
            // Materialize V8's lazy stack before copying descriptors. A copied stack
            // accessor cannot read the original Error's private stack storage.
            let stack = err.stack;
            if (stack) {
              // Wrapped coercion errors can have a different message from their
              // original stack header. Remove complete multiline keys even there,
              // before their embedded `at ...` lines can be parsed as frames.
              for (const name of redacted.propertyNames) {
                if (name.includes('\n')) stack = stack.split(name).join(REDACTED);
              }
              stack = redactText(stack.replace(err.message, redactText(err.message, true)));
            }
            const telemetryError = Object.create(Object.getPrototypeOf(err), Object.getOwnPropertyDescriptors(err));
            if (stack) {
              Object.defineProperty(telemetryError, 'stack', {
                value: stack,
                writable: true,
                configurable: true,
                enumerable: false,
              });
            }
            Sentry.captureException(telemetryError);
          } else {
            Sentry.captureException(err);
          }
        });
      }
    },
  }),
});
