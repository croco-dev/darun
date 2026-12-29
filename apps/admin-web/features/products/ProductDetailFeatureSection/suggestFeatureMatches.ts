export type FeatureText = { name: string; summary: string | null };

type ExistingFeature = FeatureText & { id: string };
type Direction = { from: string; to: string };

const trailingSummaryEnding =
  /^([\p{L}\p{N}]{2,}?)(?:합니다|하[는며고기]|해서|할|에서|으로|에게|부터|까지|[을를은는이가과와에로도])$/u;
const genericNameWords = new Set(['api', 'sdk', 'feature', 'tool', '기능', '도구', '지원']);
const genericSummaryWords = new Set([
  ...genericNameWords,
  '제공',
  '있습니다',
  '사용자',
  '여러',
  '함께',
  '관리자',
  '설정',
  '메뉴',
  '화면',
  '바로',
  '사용',
  '이용',
  '가능',
  '가능합니다',
]);
const formatWithOptionalNoun = String.raw`([\p{L}\p{N}+#]+?)(?:\s+(?:파일|문서|이미지|형식|포맷|사진|데이터))*`;
const conversionSource = `${formatWithOptionalNoun}(?:을|를|에서)`;
const conversionTarget = `${formatWithOptionalNoun}(?:으로|로)`;
const conversionBoundary = String.raw`(?:^|[^\p{L}\p{N}+#])`;
const sourceFirstConversion = new RegExp(
  String.raw`${conversionBoundary}${conversionSource}\s+${conversionTarget}\s+변환`,
  'gu'
);
const targetFirstConversion = new RegExp(
  String.raw`${conversionBoundary}${conversionTarget}\s+${conversionSource}\s+변환`,
  'gu'
);

function normalizedText(text: string) {
  return text.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
}

function nameKey(name: string) {
  return normalizedText(name).replaceAll(' ', '');
}

export function hasSameFeatureName(left: string, right: string) {
  const key = nameKey(left);
  return key.length > 0 && key === nameKey(right);
}

function normalizedSummary(summary: string | null) {
  return normalizedText(summary ?? '')
    .replace(/[.。]$/u, '')
    .trimEnd();
}

function words(text: string) {
  return text.match(/[\p{L}\p{N}]+[+#]*/gu) ?? [];
}

function summaryStem(word: string) {
  return word.replace(trailingSummaryEnding, '$1');
}

function explicitConversionDirection(summary: string): Direction | undefined {
  const sourceFirst = [...summary.matchAll(sourceFirstConversion)];
  const targetFirst = [...summary.matchAll(targetFirstConversion)];
  if (sourceFirst.length + targetFirst.length !== 1) return undefined;
  const [, first, second] = (sourceFirst[0] ?? targetFirst[0])!;
  const [from, to] = sourceFirst.length ? [first, second] : [second, first];
  return from && to && from !== to ? { from, to } : undefined;
}

function markedParticipants(terms: string[], marker: RegExp) {
  return terms.flatMap(word => marker.exec(word)?.[1] ?? []);
}

function explicitParticipantDirection(terms: string[]): Direction | undefined {
  const actors = markedParticipants(terms, /^([\p{L}\p{N}]{2,})[이가]$/u);
  if (actors.length !== 1) return undefined;
  const recipients = markedParticipants(terms, /^([\p{L}\p{N}]{2,}?)(?:에게|한테|께)$/u);
  const targets = recipients.length ? recipients : markedParticipants(terms, /^([\p{L}\p{N}]{2,})[을를]$/u);
  if (targets.length !== 1 || actors[0] === targets[0]) return undefined;
  return { from: actors[0]!, to: targets[0]! };
}

function hasReversedDirection(proposal: Direction | undefined, candidate: Direction | undefined) {
  return proposal !== undefined && candidate?.from === proposal.to && candidate.to === proposal.from;
}

function nameTermsForComparison(name: string[]) {
  const terms = name.map(summaryStem);
  const specificTerms = terms.filter(word => !genericNameWords.has(word));
  return new Set(specificTerms.length ? specificTerms : terms);
}

function sameTerms(reference: Set<string>, candidate: Set<string>) {
  return candidate.size > 0 && candidate.size === reference.size && [...candidate].every(word => reference.has(word));
}

function compareTerms(left: string, right: string) {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

function summaryWords(words: string[]) {
  const terms = new Map<string, string>();
  for (const word of words) {
    const stem = summaryStem(word);
    if (word.length >= 2 && !genericSummaryWords.has(word) && !genericSummaryWords.has(stem)) {
      terms.set(word, stem);
    }
  }
  return terms;
}

function commonSummaryWords(reference: Map<string, string>, candidate: Map<string, string>) {
  const unmatched = new Map(candidate);
  const shared = new Set<string>();

  for (const word of reference.keys()) {
    if (unmatched.delete(word)) shared.add(word);
  }

  for (const [word, stem] of reference) {
    if (candidate.has(word)) continue;
    for (const [otherWord, otherStem] of unmatched) {
      if (word === otherStem || stem === otherWord || stem === otherStem) {
        shared.add(word === otherStem ? word : stem);
        unmatched.delete(otherWord);
        break;
      }
    }
  }

  return [...shared];
}

function commonWords(reference: string[], other: string[]) {
  const otherWords = new Set(other);
  return [...new Set(reference.filter(word => word.length >= 2 && otherWords.has(word)))];
}

function nameOverlap(proposalRoleWords: string[], roleWords: string[], nameMatches: string[]) {
  const specificNameMatches = nameMatches.filter(word => !genericNameWords.has(word));
  const shorterNameSize = Math.min(new Set(proposalRoleWords).size, new Set(roleWords).size);
  const lastNameWord = roleWords.at(-1);
  const sharedNameEnding =
    lastNameWord === proposalRoleWords.at(-1) && specificNameMatches.includes(lastNameWord ?? '');
  const closeNames =
    (sharedNameEnding || specificNameMatches.length >= 2) && specificNameMatches.length * 2 >= shorterNameSize;
  return { specificNameMatches, shorterNameSize, closeNames };
}

function nameSupportedBySummary(
  nameMatches: string[],
  summaryMatches: string[],
  distinctSummaryMatches: string[],
  closeNames: boolean
) {
  if (nameMatches.length > 0 && distinctSummaryMatches.length > 0) return true;
  if (!closeNames) return false;
  return (
    nameMatches.length >= 2 ||
    summaryMatches.some(word => nameMatches.includes(word) || nameMatches.includes(summaryStem(word)))
  );
}

function summarySupportsRephrasing(
  sameNamePhrase: boolean,
  allTermsMatch: boolean,
  endingMatches: boolean,
  independentSummaryTerms: number
) {
  if (allTermsMatch) return !sameNamePhrase || endingMatches;
  return !sameNamePhrase && endingMatches && independentSummaryTerms >= 2;
}

export function suggestFeatureMatches(proposal: FeatureText, features: ExistingFeature[]) {
  const proposalName = words(normalizedText(proposal.name));
  const proposalNamePhrase = proposalName.join('');
  const proposalRoleWords = proposalName.filter(word => !genericNameWords.has(word));
  const proposalNameTerms = nameTermsForComparison(proposalName);
  const proposalSummaryText = normalizedSummary(proposal.summary);
  const proposalDirection = explicitConversionDirection(proposalSummaryText);
  const proposalSummaryTokens = words(proposalSummaryText);
  const proposalParticipants = explicitParticipantDirection(proposalSummaryTokens);
  const proposalSummary = summaryWords(proposalSummaryTokens);
  const proposalSummarySize = proposalSummary.size;
  const preparedFeatures = features.flatMap(feature => {
    const summaryText = normalizedSummary(feature.summary);
    const summaryTokens = words(summaryText);
    if (
      hasReversedDirection(proposalDirection, explicitConversionDirection(summaryText)) ||
      hasReversedDirection(proposalParticipants, explicitParticipantDirection(summaryTokens))
    ) {
      return [];
    }

    const summary = summaryWords(summaryTokens);
    const summaryKey = [...new Set(summary.values())].sort(compareTerms).join(' ');
    return [{ feature, summaryText, summary, summaryKey }];
  });
  const summaryFrequency = new Map<string, number>();
  for (const { summaryKey } of preparedFeatures) {
    summaryFrequency.set(summaryKey, (summaryFrequency.get(summaryKey) ?? 0) + 1);
  }

  return preparedFeatures
    .flatMap(({ feature, summaryText, summary, summaryKey }) => {
      const name = words(normalizedText(feature.name));
      const sameName = hasSameFeatureName(feature.name, proposal.name);
      const roleWords = name.filter(word => !genericNameWords.has(word));
      const sameNameWords = sameName || sameTerms(proposalNameTerms, nameTermsForComparison(name));

      const nameMatches = commonWords(proposalName, name);
      const summaryMatches = commonSummaryWords(proposalSummary, summary);
      const summarySize = summary.size;
      const hasBothSummaries = proposalSummarySize > 0 && summarySize > 0;
      const allSummaryTermsMatch =
        hasBothSummaries && summaryMatches.length === proposalSummarySize && summaryMatches.length === summarySize;
      const sameSummary =
        (hasBothSummaries && proposalSummaryText === summaryText) ||
        (allSummaryTermsMatch && summaryMatches.length >= 2);

      const nameWords = new Set([...proposalName, ...name]);
      const isDistinctFromName = (word: string) => !nameWords.has(word) && !nameWords.has(summaryStem(word));
      const distinctSummaryMatches = summaryMatches.filter(isDistinctFromName);

      const shorterSummarySize = Math.min(proposalSummarySize, summarySize);
      const similarSummary = summaryMatches.length >= 2 && summaryMatches.length * 2 >= shorterSummarySize;
      const rephrasedSummary = summarySupportsRephrasing(
        name.join('') === proposalNamePhrase,
        allSummaryTermsMatch,
        [...proposalSummary.values()].at(-1) === [...summary.values()].at(-1),
        similarSummary ? distinctSummaryMatches.length : 0
      );
      if (
        sameNameWords &&
        proposalSummaryText &&
        summaryText &&
        summaryText !== proposalSummaryText &&
        !rephrasedSummary
      ) {
        return [];
      }

      const { specificNameMatches, shorterNameSize, closeNames } = nameOverlap(
        proposalRoleWords,
        roleWords,
        nameMatches
      );
      const hasDistinctSummary = summaryFrequency.get(summaryKey) === 1;
      const similarName =
        hasBothSummaries && hasDistinctSummary
          ? nameSupportedBySummary(specificNameMatches, summaryMatches, distinctSummaryMatches, closeNames)
          : closeNames;

      const strongSharedSummary = allSummaryTermsMatch && summaryMatches.length >= 3;
      const supportedBySummary = hasDistinctSummary ? sameSummary || similarSummary : strongSharedSummary;
      if (!sameName && !similarName && !supportedBySummary) return [];

      const score =
        Number(sameName) * 2 +
        specificNameMatches.length / Math.max(shorterNameSize, 1) +
        Number(hasDistinctSummary) *
          (Number(sameSummary) * 2 + summaryMatches.length / Math.max(proposalSummarySize, summarySize, 3));
      return [{ feature, nameMatches, summaryMatches, sameName, score }];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}
