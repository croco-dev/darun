/// <reference lib="es2022.intl" />

import type { NormalizedResearchSource, ResearchAnchor, ResearchFeatureAvailability } from '@darun/products-domain';
import { normalizeReviewedResearchText } from '@darun/products-domain/research';
import { maskCalendarAbbreviationStops } from './productResearchFeatureScope';
import {
  canonicalResearchRegion,
  koreanResearchRegionPattern,
  researchRegionIncludes,
  researchRegionsOverlap,
} from './productResearchGeography';
import {
  hasResearchPriceCondition,
  isUniversalResearchPlanLabel,
  namedResearchPlanLabel,
  quotedKoreanScope,
  researchApplicationPlatforms,
  researchFileFormats,
} from './productResearchQuotedConditions';
import { withoutContentSharing, withoutHandledItemTiming } from './researchCapabilityWording';

export const researchAvailabilityHolds = ['PLANNED', 'LIMITED_BETA', 'REVIEW_REQUIRED'] as const;
export type ResearchAvailabilityAnchor = ResearchAnchor & {
  availabilityHold?: (typeof researchAvailabilityHolds)[number];
  scopeOnly?: true;
  holdOnly?: true;
};

const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });
const betaTransition =
  /\b(?:out of|graduat\w* from|no longer in|formerly in) (?:(?:private|public|limited|closed) )?beta\b|베타(?:를)?\s*(?:종료하고|마치고)/iu;
const betaGraduation =
  /\b(?:is out of|(?:(?:has|have) )?(?:graduated from|left)) (?:(?:private|public|limited|closed) )?beta and (?:(?:is|became) )?(?:now )?(?=generally available\b)/iu;
const betaClosure =
  /\b(?:(?:ended|ending|closing|completed|completing|concluded|concluding)(?: the| its)?|closed(?: the| its|(?= (?:private|public|limited|closed) beta))) (?:(?:private|public|limited|closed) )?beta\b|(?:(?:비공개|제한)\s*)?베타(?:를)?\s*(?:마치고|종료하고)/iu;
const betaReentryVerb = 'returned|reverted|re[- ]?entered|went back';
const betaReentry = new RegExp(
  String.raw`\b(?:${betaReentryVerb}|back in|(?:moved|put|brought)\b[^.!?]{0,80}\bback)\b|다시\s*(?:비공개|제한)?\s*베타`,
  'iu'
);
const reenteredFeature = new RegExp(
  String.raw`^(?:(?:has|have) )?(?:${betaReentryVerb}|moved|put|brought) (.+?) (?:back )?(?:to|into) (?:an? |the )?(?:(?:private|public|limited|invitation only) )?beta\b`,
  'u'
);
const generalAvailabilityTransition =
  /\b(?:moved|transitioned|graduated) from (?:(?:an?|the) )?(?:(?:private|public|limited) )?beta to general availability\b/iu;
const betaQualifier = '(?:(?:private|public|limited|closed|open|invite[- ]only|invitation[- ]only) )?';
const betaProgram = `(?:an? |the |its )?${betaQualifier}beta`;
const afterEarlierStage = `after (?:${betaProgram}|(?:the )?${betaQualifier}(?:preview|announcement))`;
const followsEarlierStage = new RegExp(
  String.raw`\b(?:${afterEarlierStage}|previously announced)\b|(?:베타|예고)\s*(?:이후|를\s*거쳐)`,
  'iu'
);
const earlierStageLead = new RegExp(String.raw`^${afterEarlierStage}[,\s]+`, 'iu');
const earlierStageTail = new RegExp(`^(?:out of beta|${afterEarlierStage})$`, 'u');
const beta =
  /\b(?:(?:private|public|limited|closed|open|invitation[- ]only|invite[- ]only) beta|(?:in|as|into|entered|started|opened) (?:an? |the )?beta|beta (?:access|testing|program|available|open|for)|early access|(?:private|public|closed|limited|invitation[- ]only) preview|(?:closed|invitation[- ]only) (?:testing|trial|pilot) (?:cohort|group|program)|preview channel|as a preview)\b|\b(?:available|accessible|offered|open|exclusive|limited|restricted) (?:only )?(?:to|for) (?:the |invited )?beta (?:testers?|participants?|users?)\b|\(\s*beta\s*\)|\bbeta\b[.!?]?$|베타|얼리\s*액세스/iu;
const betaCapabilityLabel =
  /\b(?:is|are|remains?|stays?) (?:an? )?beta(?:[- ]only)? (?:feature|function|capability)\b/iu;
const betaCapabilityPhase = new RegExp(
  String.raw`\b(?:in|during|as part of) (?:${betaProgram}|early access)(?: only)?(?: for [^.!?]{1,65})?[.!?]?\s*$`,
  'iu'
);
const capabilityLaunchForecast =
  /,\s*(?:launching|releasing|shipping|rolling out|going live) (?:soon|next (?:week|month|quarter|year))\b/iu;
const betaEntry = new RegExp(
  String.raw`\b(?:entered|started|began|opened|launched) ${betaProgram}\b|베타(?:를)?\s*(?:시작|개시)`,
  'iu'
);
const betaAudience =
  /\b(?:invited|invitation|selected (?:users|customers|workspaces)|limited rollout|waitlist)\b|초대|일부\s*(?:사용자|고객)|대기\s*목록/iu;
const restrictedAvailability =
  /\b(?:invite[- ]only|by invitation only|limited rollout|waitlist|pilot (?:group|program)|hand[- ]picked group|a handful of|design partners|subject to approval|requires? (?:an? )?invitation|(?:to|for) [1-9]?\d(?:\.\d+)?% of (?:customers|users|accounts|workspaces|teams))\b|\b(?:limited|restricted) to\b[^.!?]{0,75}\b(?:invited|selected|users|customers|workspaces|admins|administrators|owners|members|participants|partners|regions|accounts|organizations|teams|tenants)\b|\b(?:only (?:to|for)|(?:to|for) invited)\b|\b(?:to|for)\b[^.!?]{0,75}\bonly\b|\bonly\b[^.!?]{0,75}\b(?:can (?:use|access|participate|try)|(?:have|has) access|eligible)\b|\b(?:to|for)\b[^.!?]{0,65}\b(?:who (?:receive|received) an invitation|selected (?:users|customers|workspaces))\b|초대제|초대받은[^.!?]*(?:한해|만)|(?:일부|선정된|선택된)\s*(?:사용자|고객|워크스페이스|관리자)[^.!?]{0,24}(?:에게만|에만|에 한해)/iu;
const planType = String.raw`\s+(?:subscriptions?|plans?|tiers?)\b`;
const standardPlanRestriction = new RegExp(
  String.raw`\b(?:only (?:(?:available|accessible|offered) )?(?:for|to|on)|(?:limited|restricted|exclusive) to|requires?|must (?:have|use|be on)) (?:all )?(?:(?:customers|users|workspaces|members|subscribers) (?:on|with|using|of) )?(?:an? |the )?(${namedResearchPlanLabel})${planType}`,
  'giu'
);
const passiveRequiredPlan = new RegExp(
  String.raw`(?:^|(?<=[.!?]\s))(?:(?:an?|the)\s+)?(${namedResearchPlanLabel})${planType}\s+(?:is|are) required\b`,
  'giu'
);
const participationPlan = new RegExp(
  String.raw`\b(?:on|under|with|using|for|to) (?:an? |the )?(${namedResearchPlanLabel})${planType}(?: (?:customers|users|members|subscribers))?`,
  'giu'
);
const planned =
  /\b(?:(?:is|are) upcoming|coming (?:soon|next|in|on|to)|(?:is|are) targeting|(?:is|are|was|were) (?:on the roadmap|planned\b|scheduled\b)|(?:planned|scheduled|slated) (?:for|to)|(?:plans?|expects?|aims?|intends?) to (?:release|launch|ship|roll out|offer|provide|introduce|support|make|open|add)|announced for (?:release|launch)|set to|slated to|expected to|not yet|(?:launches|releases|rolls out|goes live|ships) (?:tomorrow|next (?:week|month|quarter|year))|(?:will|would)\b[^.!?]{0,60}\b(?:available|accessible|release[ds]?|launch(?:ed)?|support(?:ed)?|roll(?:ed)? out|ship(?:ped)?|go live|add(?:ed)?|introduce(?:d)?|offer(?:ed)?|provide(?:d)?|open (?:an? )?(?:private )?beta))\b|(?:출시|제공|지원|공개)\s*(?:할\s*)?(?:예정|계획|예고)|정식\s*(?:출시|공개|제공)\s*(?:하면|되면|할\s*경우)|(?:다음\s*(?:달|주|분기)|내년|곧(?!\p{L}))[^.!?]{0,60}(?:출시|공개|제공|지원)(?:합니다|됩니다)|(?:출시|공개|제공|지원)\s*할\s*것(?:입니다|이다)|(?:개발|준비)\s*중(?:입니다|이다)?|아직[^.!?]*(?:않|없)/iu;
const completedRollout = /completed (?:the |its )?rollout of/u;
const completedGoLive = /(?:went live|(?:has|have) gone live)\b/iu;
const currentGoLive = /(?:is|are) now live\b(?! (?:streaming|broadcasting)\b)/iu;
const reportedAvailability = /\b(?:announc(?:e|es|ed)|confirm(?:s|ed)|report(?:s|ed)|say(?:s)?|said|stated)\b/iu;
const released = new RegExp(
  String.raw`\b(?:generally available|officially (?:released|launched)|(?:reached|entered) general availability|(?:announc(?:ed|es)|pleased to announce) the general availability of|released|launched|shipped|rolled out|${completedGoLive.source}|${currentGoLive.source}|${completedRollout.source})\b|정식(?:으로)?\s*(?:출시|공개|제공)(?:했|했습|되었|됐|합니|됩니)|(?:출시|공개)했습니다`,
  'iu'
);
const universalAudience =
  /(?:(?:all (?:of )?|100(?:\.0+)?\s*(?:%|percent|per cent) of )(?:(?:its|the) )?(?:users|customers|accounts|workspaces)|(?:every|each) (?:user|customer|account|workspace)|everyone|everybody|anyone|anybody|the public)/
    .source;
const availableToEveryone = new RegExp('\\bavailable (?:to|for) ' + universalAudience + '\\b', 'iu');
const introducedToEveryone = new RegExp(String.raw`\bintroduced [^.!?]{1,100} (?:to|for) ${universalAudience}\b`, 'iu');
const universalAccess = new RegExp(String.raw`\b${universalAudience} (?:can|may|are able to)\b`, 'iu');
const unrestrictedAudience = new RegExp(String.raw`\b(?:to|for) ${universalAudience}\b`, 'iu');
const koreanUniversalAccess =
  /(?:모든|전체) (?:고객|사용자|워크스페이스)(?:(?:에게|에) (?:정식(?:으로)? )?(?:제공|공개|출시)|(?:이|가|은|는) [^.!?]{1,70}\s*수\s*있)|(?:누구나|누구든지)\s+[^.!?]{1,70}\s*수\s*있/u;
const generalAudienceQualifier = new RegExp('\\b(?:(?:to|for) ' + universalAudience + '|globally|worldwide)\\b', 'iu');
const rolloutCohortSize = String.raw`\d+(?:[,.\u00a0\u202f ]\d{3})*`;
const enrollmentCap =
  /\b(?:enrollment|registration|sign[- ]?ups?) (?:is|are) (?:capped|limited|restricted) (?:at|to) \d[\d,]* (?:users|customers|accounts|workspaces|teams|participants)\b/iu;
const upcomingLabel = /^(?:upcoming (?:feature|release|launch)\b|next up\s*[:：])/iu;
const datedForecastHeading = /^(?:coming|launching|releasing|shipping|rolling out)\s+[^:：.!?]{1,50}[:：]\s*/iu;
const plannedAvailability =
  /\b(?:will|would)\b[^.!?]{0,65}\b(?:reach|enter) general availability\b|\b(?:projected|anticipated|forecast(?:ed)?) to (?:ship|launch|release|roll out|go live|become (?:generally )?available)\b|\b(?:may|might|could|should) (?:release|launch|ship|debut|introduce|roll out|go live|become (?:generally )?available)\b|\b(?:is|are) coming[.!?]?$|\b(?:pencil(?:l)?ed in|postponed|deferred|prepared for (?:a )?future (?:launch|release))\b|(?:출시|공개|제공|지원)(?:을|를)\s*(?:목표|앞두)|(?:선보일|도입할)\s*예정/iu;
const delayedAvailability =
  /\b(?:won[’']t|wouldn[’']t|will not|would not) (?:be (?:generally )?(?:available|accessible|offered|supported|released|launched)|launch|ship|go live) (?:until|before)\b/iu;
const prospectiveAvailability =
  /\b(?:will|would) be included (?:in|with|on|by)\b|\b(?:is|are|was|were) (?:still )?earmarked for [^.!?]{1,55}\b(?:launch|release|rollout)\b/iu;
const tentativeRollout =
  /\b(?:considering|evaluating|exploring|planning) [^.!?]{1,85}\bfor\s+[^.!?]{1,55}\b(?:update|release|launch|rollout)\b/iu;
const developmentStatus =
  /\b(?:is|are|was|were) (?:(?:still|currently) )?(?:in|under) development\b(?!\s+(?:branch|environment|mode)\b)/iu;
const koreanPlannedDecision = /(?:선보이|(?:출시|공개|제공|지원|도입)\s*하)기로\s*(?:했|하였|정했|결정|합의|확정)/u;
const koreanEffectiveAccess = /(?:년|월|일)\s*부터\s*[^.!?]{0,55}(?:사용|이용|접근)할\s*수\s*있/u;
const plannedBeta = new RegExp(
  String.raw`\b(?:(?:plans?|is planning|expects?) (?:for )?|(?:will|would|plans? to|expects? to|is planning to) (?:soon )?(?:enter|start|begin|open|be in) )${betaProgram}\b`,
  'iu'
);
const scheduledBetaEntry = new RegExp(String.raw`\b(?:enters|starts|begins|opens) ${betaProgram}\b`, 'iu');
const roadmapStatement = /\b(?:is|are) on (?:our|their|its|the) roadmap\b/iu;
const projectedEvent =
  /\b(?:expects?|anticipates?|projects?|plans? for) [^.!?]{1,80}\bto (?:ship|launch|release|roll out|go live|be(?:come)? (?:generally )?available)\b/iu;
const unavailableYet = /\bnot (?:available|accessible|released|launched) yet\b/iu;
const launchesSoon = /\b(?:launch(?:es|ing)|releas(?:es|ing)|roll(?:s|ing) out|ships|shipping|goes live) soon\b/iu;
const announcedUpcomingLaunch =
  /\b(?:will|would) arrive\b|(?:다음\s*(?:달|주|분기)|내년|곧(?!\p{L}))[^.!?]{0,60}(?:선보입니다|도입(?:합니다|됩니다))/iu;
const futureTiming =
  /\b(?:soon|tomorrow|next (?:week|month|quarter|year)|later this (?:week|month|quarter|year)|this (?:spring|summer|fall|autumn|winter)|(?:early|mid|late) 20\d{2})\b/iu;
const futureCapability = /\bwill (?:soon |also )?(?:let|allow|enable|help|be (?:enabled|activated|turned on))\b/iu;
function isNamedCapabilityForecast(statement: string, featureName: string | undefined): boolean {
  const forecast = futureCapability.exec(statement);
  if (!forecast || !featureName) return false;
  const subject = statement.slice(0, forecast.index);
  return (
    !/\b(?:using|enabling|configuring|when|after|once|if|by|with)\b/iu.test(subject) &&
    endsWithName(subject, featureName)
  );
}
function endsWithName(text: string, name: string): boolean {
  return ` ${normalizeResearchFeatureName(text)}`.endsWith(` ${normalizeResearchFeatureName(name)}`);
}
const futureReadiness =
  /\b(?:will|would|should|may|might|could)(?: soon)? (?:be|become) ready (?:to (?:use|launch|ship)|for (?:use|launch|release))\b/iu;
const datedIntent =
  /\b(?:(?:plans?|expects?|aims?|intends?|hopes?|(?:is|are|was|were) (?:planning|hoping)) to|plans? on|(?:is|are|was|were) (?:targeting|(?:aiming|planning|hoping) for)|(?:will|would|should|may|might|could)(?: soon)? (?:be|become) (?:ready|able to (?:use|access|try|export|import|create|manage)))\b/iu;
const aspirationalLaunch = /\b(?:hopes?|is hoping) to (?:launch|release|ship|introduce|roll out)\b/iu;
const plannedReleaseTrain = /\b(?:lists?|listed|plans?|scheduled)\b[^.!?]{0,65}\bfor (?:the )?next release train\b/iu;
const intendedLaunch =
  /\b(?:(?:is|are|was|were) (?:(?:preparing|getting ready|planning) )?to|(?:has|have) yet to) (?:launch|release|ship|introduce|roll out|go live)\b|\b(?:is|are|was|were) on track for [^.!?]{0,65}\b(?:launch|release|rollout)\b/iu;
const pendingLaunch =
  /\b(?:(?:is|are|was|were) (?:due for|pending|awaiting) (?:an? |the )?(?:launch|release)|(?:launch|release) (?:is|are|was|were) pending)\b/iu;
const gatedReleaseAudience =
  /\b(?:available|accessible|open) (?:to|for) (?:(?:selected|invited|approved) (?:workspace |account )?(?:administrators|admins|users|members|owners|customers)|participants? in (?:the |an? )?alpha (?:program|trial|test))\b/iu;
const requiresInvitation =
  /\b(?:must be invited (?:in order )?to (?:use|access|participate|try|join)|(?:an )?(?:invitation|invite) is required)\b/iu;
const negatedRelease =
  /\b(?:not|never|won't|isn't|aren't|wasn't|no longer|if|when|once|unless|until|provided that|pending approval)\b|(?:미출시|아니|않|취소|중단)/iu;
const withdrawnAvailability =
  /\b(?:no longer (?:available|offered|supported)|(?:was|were|has been|have been) (?:withdrawn|retired|discontinued)|(?:discontinued|withdrew|retired) [^.!?]+)\b|(?:제공|지원)(?:을|이)?\s*중단/iu;
const continuation =
  /^(?:(?:(?:the|this) )?(?:beta cohort|cohort)\b|(?:the|this) (?:beta|preview)|(?:workspace |account )?access|(?:workspace|account) (?:admins|administrators|owners|members|users)\b|(?:admins|administrators|owners|members|users|customers)\b[^.!?]{0,65}\b(?:are eligible|can participate|can use|have access)\b|available\b|availability\b|participants?\b|eligible (?:users|customers|admins|participants)\b|participation|eligibility|(?:each|every) (?:workspace|account|user|organi[sz]ation|team)\b|(?:use|try|access) (?:it|this feature)\b|only\b|it\b|(?:this|the) (?:feature|rollout|offering|launch|release)\b|initially\b|invited\b|beta participants|(?:이번|해당|이)\s*베타|(?:해당|이)\s*기능|참여\s*대상|이용\s*대상)/iu;
const availabilityLead =
  /^(?:(?:however|nevertheless|meanwhile|currently|now|for now|at present|다만|하지만|현재|당분간)[,\s]+)+/iu;
function continuesSubject(sentence: string): boolean {
  const statement = sentence.replace(availabilityLead, '');
  return (
    continuation.test(statement) ||
    /^we (?:(?:plan|expect|aim|intend|hope) to|will|would|should|may|might|could) [^.!?]{1,65}\b(?:it|this feature)\b/iu.test(
      statement
    ) ||
    (/^we /iu.test(statement) &&
      statement.search(intendedLaunch) === 3 &&
      /\b(?:it|this feature)\b/iu.test(statement)) ||
    /^(?:베타\s*)?(?:이용|사용|참여|지원|내보내기|다운로드)\s*(?:대상|한도|제한)/u.test(statement) ||
    /^(?:still )?in (?:an? |the )?(?:(?:private|public|limited|closed|invite[- ]only|invitation[- ]only) )?beta\b/iu.test(
      statement
    )
  );
}
const usagePeriodNames = 'second|minute|hour|day|week|month|quarter|year|sec|min|hr';
const usageScopeNames = String.raw`(?:${usagePeriodNames})s?|workspace|account|organi[sz]ation|project|team|tenant|user|export|request|file|upload`;
const usageAmount = String.raw`\b(\d[\d,.]*)[-\s]*(rows?|files?|requests?|exports?|downloads?|items?|records?|results?|bytes?|[kmgt]i?b)\b`;
const explicitDenominatorLead = String.raw`(?:\s+(?:per|each|every)\s+|\s*/\s*)`;
const usageDenominator = String.raw`(?:\s+a\s+|${explicitDenominatorLead})(?:(\d[\d,.]*)[-\s]+)?(${usageScopeNames})\b`;
const unrecognizedDenominator = new RegExp(
  String.raw`^${explicitDenominatorLead}((?:(?!(?:and|or|but)\b)[\p{L}\d-]+(?:[ \t]+|\b)){1,5})`,
  'iu'
);
const usageCadence = { hourly: 'hour', daily: 'day', weekly: 'week', monthly: 'month' } as const;
const cadenceNames = Object.keys(usageCadence).join('|');
const leadingCadence = new RegExp(String.raw`\b(${cadenceNames})\b`, 'giu');
const trailingCadence = new RegExp(String.raw`^\s+(${cadenceNames})\b`, 'iu');
const usageScopeAliases = { sec: 'second', min: 'minute', hr: 'hour', organisation: 'organization' } as const;
const usageLimit = new RegExp(
  String.raw`\b(?:caps?|capped|up to|at most|no more than|cannot exceed|below|${cadenceNames}|limits?|limited to (?=\d)|maximum|max|quota|per (?:${usagePeriodNames}|export|request|file|upload)|expires? after)\b|${usageAmount}(?:${usageDenominator}|${explicitDenominatorLead}[\p{L}\d])|최대|한도|\d+\s*(?:행|건|개)(?:까지만|까지 가능)`,
  'iu'
);
const usageQualifier = new RegExp(String.raw`(?:${usageDenominator}|\s+(?:in )?(total)\b)`, 'giu');
const usageQuantity = new RegExp(String.raw`${usageAmount}((?:${usageQualifier.source})*)`, 'giu');
const releaseUsageQualifier = new RegExp(
  '^(?:with|subject to) (?:(?:a|the) )?(?:maximum|limit|cap|quota)(?: of)? ' + usageQuantity.source + '$',
  'iu'
);
const unlimitedUsage =
  /\b(?:unlimited|no (?:\w+ )?(?:limit|cap|quota)|without (?:a |an )?(?:limit|cap|quota))\b|무제한|한도\s*없|제한\s*없이/iu;
const koreanUsageQuantity = /\b(\d[\d,.]*)\s*(행|건|개|회)/gu;
const koreanUsagePeriods = [
  [/초당|매초/gu, 'second'],
  [/분당|매분/gu, 'minute'],
  [/시간당|매시간/gu, 'hour'],
  [/일당|일간|하루에|매일/gu, 'day'],
  [/주당|주간|매주|주\s*\d/gu, 'week'],
  [/월당|월간|매월|한 달에/gu, 'month'],
  [/분기당|분기마다/gu, 'quarter'],
  [/년당|연간|매년/gu, 'year'],
  [/한\s*번에/gu, 'export'],
] as const;

function normalizeUsageInterval(count: string | undefined, unit: string): string {
  const singular = unit.toLowerCase().replace(/s$/u, '');
  const scope = usageScopeAliases[singular as keyof typeof usageScopeAliases] ?? singular;
  const interval = count?.replace(/,/gu, '');
  return interval && Number(interval) !== 1 ? `${interval} ${scope}` : scope;
}

function koreanUsagePeriod(context: string): string {
  let period = '';
  let closest = -1;
  for (const [pattern, unit] of koreanUsagePeriods) {
    const matches = Array.from(context.matchAll(pattern));
    const match = matches[matches.length - 1];
    if (match && match.index > closest) {
      closest = match.index;
      const count = /\b(\d[\d,.]*)\s*$/u.exec(context.slice(0, closest))?.[1];
      period = normalizeUsageInterval(count, unit);
    }
  }
  return period;
}
const expiryNumberWords = [
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];
const expiryDuration = new RegExp(
  String.raw`\bexpire(?:s|d)? after (\d[\d,.]*|${expiryNumberWords.join('|')}) (minutes?|hours?|days?|weeks?|months?|years?)\b`,
  'giu'
);
const roleNoun = String.raw`(?:non[- ](?:administrators?|admins?|owners?|members?)|administrators?|admins?|owners?|members?|(?:api )?developers?|employees?|contractors?|guests?|design partners?|users?|customers?|subscribers?|organi[sz]ations?|teams?)`;
const capabilityAudience = String.raw`(?:${roleNoun}|accounts?|workspaces?|participants?|testers?|tenants?)`;
const capabilityActor = String.raw`(?:[\p{L}-]+ ){0,4}${capabilityAudience}`;
const invitedCapability = new RegExp(
  String.raw`\b(?:lets?|allows?|enables?|letting|allowing|enabling) (?:only )?(?:invited|selected|approved) ${capabilityActor} (?:to )?\p{L}+\b`,
  'iu'
);
const partialCohort = String.raw`(?:(?:the )?(?:first|initial) ${rolloutCohortSize}|(?:[1-9]?\d(?:\.\d+)?\s*(?:%|percent|per cent)|a (?:subset|fraction|handful|small group)) of)`;
const restrictedAudience = String.raw`(?:(?:only |just )?${partialCohort} ${capabilityActor}|(?:only )?(?:invited|selected|approved) ${capabilityActor}|(?:only |just )?${capabilityActor} (?:(?:with|holding|who (?:has|have|holds?|receives?|received)) (?:an? |the )?invitation|who (?:is|are|was|were) invited|(?:created|opened|registered|established|set up) (?:before|after|since|on or before|on or after)))`;
const restrictedCapabilityAudience = new RegExp(String.raw`^${restrictedAudience}\b`, 'iu');
const restrictedRolloutAudience = new RegExp(String.raw`\b(?:to|for) ${restrictedAudience}\b`, 'iu');
const scopedRole = String.raw`(?:(?:workspace|account) )?${roleNoun}`;
const roleList = String.raw`(${scopedRole}(?:\b(?:,? (?:and|or) |, )${scopedRole})*)\b`;
const betaAudienceRoles = new RegExp(
  String.raw`\b${betaProgram} (?:for|among|to) (?:(?:invited|selected|approved) )?${roleList}`,
  'iu'
);
const audienceRegions = new Map([
  ['canadian', 'canada'],
  ['british', 'united kingdom'],
  ['french', 'france'],
  ['german', 'germany'],
  ['spanish', 'spain'],
  ['japanese', 'japan'],
  ['australian', 'australia'],
  ['new zealand', 'new zealand'],
]);
const regionNamedByAudience = new RegExp(
  String.raw`\b(${[...audienceRegions.keys()].join('|')}) (?=${scopedRole}\b)`,
  'giu'
);
const roleWords = new RegExp(String.raw`\b${roleNoun}\b`, 'giu');
const accessAction = '(?:access|use|try|participate|export|import|download|upload)';
const deniedAudience = new RegExp(
  String.raw`^\s*(?:[\p{L}-]+ ){0,3}?(?:${roleList}|workspaces?\b)\s+(?:(?:is|are) (?:(?:currently |explicitly )?excluded|not (?:yet )?(?:eligible|included))|(?:cannot|can not|can[’']t|may not|(?:is|are) not (?:allowed|permitted) to) ${accessAction}|(?:have|has) no access|(?:do|does) not (?:yet )?have access|(?:don[’']t|doesn[’']t) (?:yet )?have access)\b`,
  'iu'
);
const deniedAudienceByPredicate = new RegExp(
  String.raw`\b(?:unavailable|unsupported|not (?:yet )?(?:available|accessible|offered)) (?:to|for) (?:(?:all|any|each|every) )?${roleList}`,
  'iu'
);
const audienceException = new RegExp(
  String.raw`\b(?:to|for) ${universalAudience}[, ]+(?:except(?: for)?|excluding|other than) (?:the )?${roleList}`,
  'iu'
);
const koreanRoleNoun = '(?:관리자|소유자|멤버|구성원|사용자)';
const koreanRoleList = String.raw`(${koreanRoleNoun}(?:(?:와|과| 또는| 및)\s*${koreanRoleNoun})*)`;
const koreanAvailabilityDenial = String.raw`(?:(?:아직|더 이상)\s*)?(?:(?:사용|이용)할\s*수\s*없|(?:제공|지원)(?:되지|하지)\s*않)`;
const koreanAudienceDenial = new RegExp(
  String.raw`^(?:(?:워크스페이스|계정)\s*)?${koreanRoleList}(?:은|는|이|가|도|에게는)\s*[^.!?]{0,85}?(?:${koreanAvailabilityDenial}|(?:사용|이용|참여|접근|내보내기|다운로드)(?:할\s*수\s*없|(?:이|가)?\s*(?:불가능|금지))|지원\s*대상에서\s*제외)`,
  'u'
);
const genericUsageSubject =
  /^(?:you\b|(?:an? |the )?(?:\d+[- ](?:rows?|files?|requests?) )?(?:(?:daily|weekly|monthly|per[- ](?:workspace|account|user|export)) )?(?:(?:export|request|upload|download) )?(?:caps?|limits?|maximum|max|quota)\b|(?:(?:the|beta|all|each|every) )?(?:use|usage|exports?|downloads?|uploads?|files?|rows|requests?|participants?|testers?|users)\b|(?:한 번에|하루에|매일)\s*(?:최대\s*)?\d+|최대\s*\d)/iu;
const singularUsageSubject = /^an? (?:file|download|export|upload|request) (?:can|may|must|cannot|is|has)\b/iu;
const qualifyingAudience =
  /^(?:[\p{L}-]+ ){0,3}(?:admins|administrators|owners|members|users|customers)\b[^.!?]{0,65}\b(?:qualify|are eligible|(?:can|may) participate)\b/iu;
const koreanQualifyingAudience =
  /^(?:초대받은|선정된|승인된)\s+(?:[\p{Script=Hangul}]+\s+){0,3}(?:관리자|멤버|구성원|사용자|고객)만\s*(?:참여|이용|사용)할\s*수\s*있/u;
const purposeLedQualifier =
  /^to (?:participate|join(?: the (?:beta|trial))?|(?:use|access|try) (?:this feature|the feature|it)),\s*/iu;
const participationPrerequisite = new RegExp(
  String.raw`^(?:you|workspaces?|accounts?|${scopedRole})\s+(?:must|needs?)\s+[^.!?]{1,100}\bto (?:participate|join|use|access|try)\b`,
  'iu'
);
const betaLabel =
  /^(?:(?:private|public|closed|limited|invite only|invitation only) beta|early access|비공개 베타|공개 베타|제한 베타|초대 베타)(?: |$)/u;
const betaHeadingLabel =
  /^\s*(?:(?:(?:private|public|closed|limited|open|invite[- ]only|invitation[- ]only) )?beta|(?:비공개|공개|제한|초대) 베타)\s*[:：]\s*/iu;
const betaHeadingSubject =
  /^\s*(?:(?:private|public|closed|limited|open|invite[- ]only|invitation[- ]only) )?beta\s+for\s+([^:：]+)(?:[:：]|$)/iu;
const weekdaySchedule = /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/iu;
const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const abbreviatedMonths = [...new Set([...months.map(month => month.slice(0, 3)), 'Sept'])].join('|');
const shortCalendarDate = new RegExp(
  '\\b(?:' + months.join('|') + '|' + abbreviatedMonths + ')\\.?\\s+\\d{1,2}\\b',
  'iu'
);
const calendarMonth = new RegExp('\\b(?:in|on|by) (?:' + months.join('|') + ')\\b', 'iu');
const abbreviatedCalendarMonth = new RegExp('\\b(' + abbreviatedMonths + ')\\.?(?=\\s+\\d)', 'giu');
const writtenDate = new RegExp(`\\b(${months.join('|')})\\s+(?:(\\d{1,2}),?\\s+)?(20\\d{2})\\b`, 'i');
const shortDate = new RegExp(
  '^(?:' + months.join('|') + ')\\s+\\d{1,2}\\b|^\\d{1,2}\\s+(?:' + months.join('|') + ')\\b',
  'i'
);
const koreanDayMonth = /\b\d{1,2}월\s*\d{1,2}일/u;
const numericDate = /\b(20\d{2})[-./](\d{1,2})[-./](\d{1,2})\b|\b(20\d{2})년\s*(\d{1,2})월(?:\s*(\d{1,2})일)?/u;
// Recognize the form as a forecast without guessing the order of day and month.
const yearLastNumericDate = /\b\d{1,2}\/\d{1,2}\/20\d{2}\b/u;

const dayFirstDate = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+(${months.join('|')})\\s+(20\\d{2})\\b`,
  'gi'
);
const eligibility = /\b(?:only|restricted|limited|participat\w*|eligible)\b|대상|초대|한정|전용|참여|제한/iu;
const historicalBeta = new RegExp(
  String.raw`\b(?:was|were) (?:previously )?in (?:${betaProgram}|(?:(?:private|public) )?preview)\b`,
  'iu'
);
const contrast = /(?:[;,]\s*|(?<!\s)\s+)(?:but|while|whereas|however|다만|하지만|반면)\b/iu;
const releaseClauseBoundary = new RegExp(contrast.source + '|\\s*;\\s*', 'iu');
function formerAccess(statement: string): boolean {
  const predicate =
    /\b(?:was|were) (?:previously|formerly) (?:available|accessible|offered|limited|restricted)\b/iu.exec(statement);
  if (!predicate || contrast.test(statement)) return false;
  // A current restriction can appear before or after a mention of former access.
  const after = statement.slice(predicate.index + predicate[0].length);
  if (/[;:]|\b(?:now|currently|at present|no longer)\b/iu.test(after)) return false;
  const coordinated = after.split(/\band\b/iu).slice(1);
  if (coordinated.some(clause => /\b(?:is|are|has|have|can|may|must|remains?|requires?|needs?)\b/iu.test(clause)))
    return false;
  if (classifyResearchFeatureAvailability(statement) === 'LIMITED_BETA') return false;
  const subject = normalizeDayFirstDate(statement.slice(0, predicate.index)).replace(leadingDate, '').toLowerCase();
  return !/[,;:]|\b(?:now|currently|requires?)\b/u.test(subject) && subject.search(subjectVerb) < 0;
}
const reportedEvent = /\b(?:estimate|predict|track|monitor|see|show|check|forecast) (?:when|whether|how)\b/iu;
const subjectVerb =
  /\b(?:is|are|was|were|has|have|remains?|became|entered|returned|will|would|can|lets|allows?|enables?|helps?|supports?|offers?|requires?|needs?|plans?|starts?|started|launches|launched|releases|released|goes|rolls|ships|comes|arrives|looks?|costs?|charges?)\b/u;
const generalAvailabilityLabel = /\s*\((?:ga|general availability)\)/giu;
const scopedAvailabilityPredicate =
  /^(?:on|for|only|exclusive|available|supports? only|does not support|(?:(?:is|are|has been|have been) )?(?:currently |now )?(?:(?:not (?:yet )?|no longer )?(?:generally available|available|offered|supported)|unavailable|unsupported))\b/u;
const audienceSubject =
  /(?:^(?:the|this|that|it|its|another|some|any|all|on|in|free|pro|team|plus|premium|enterprise|mobile|desktop)\b|\b(?:users?|customers?|subscribers?|participants?|testers?|admins?|administrators?|owners?|teams?|members?|workspaces?|accounts?|organizations?|plans?|tiers?|regions?|cohorts?|developers?|employees?|contractors?|staff|partners?|guests?)\b)/u;

function contrastingSubject(clause: string): string {
  const predicate = /\b(?:is|are|remains?|stays?|will|would|launches|ships|goes live)\b/iu.exec(clause);
  return predicate ? clause.slice(0, predicate.index).trim() : '';
}

function contrastedRelease(excerpt: string, featureName: string | undefined) {
  if (!featureName) return;
  const [first, second, ...rest] = excerpt.split(releaseClauseBoundary);
  if (!first || !second || rest.length) return;
  const feature = normalizeResearchFeatureName(featureName);
  const namesFeature = (clause: string) => ` ${normalizeResearchFeatureName(clause)} `.includes(` ${feature} `);
  const signalsRelease = (clause: string) => released.test(clause) || availableToEveryone.test(clause);
  const releaseComesSecond = !namesFeature(first) && namesFeature(second) && signalsRelease(second);
  const release = releaseComesSecond ? statementWithReportDate(second, first) : first.trim();
  if (!signalsRelease(release)) return;
  const other = releaseComesSecond ? normalizeDayFirstDate(first).replace(leadingDate, '') : second;
  const qualification = other.trim().replace(/^(?:it|this feature)\s+/iu, '');
  if (
    scopedAvailabilityPredicate.test(qualification.toLowerCase()) &&
    readExcludedScope(qualification).some(values => values.length > 0)
  )
    return { event: release, includesException: true };
  const subject = contrastingSubject(other);
  if (!subject) return;
  const phase = classifyResearchFeatureAvailability(other);
  if (phase !== 'LIMITED_BETA' && phase !== 'PLANNED') return;
  const sibling = normalizeResearchFeatureName(subject);
  if (
    !/^\p{Lu}/u.test(subject) ||
    sibling.includes(feature) ||
    audienceSubject.test(sibling) ||
    sibling.match(platformName) ||
    namedRegions(sibling).length > 0 ||
    (!generalAudienceQualifier.test(release) && !hasResearchAvailabilityScope(release)) ||
    !namesFeature(release)
  ) {
    return;
  }
  return { event: release, includesException: false };
}

export function classifyResearchFeatureAvailability(
  excerpt: string,
  featureName?: string,
  productNames: readonly string[] = []
): ResearchFeatureAvailability['stage'] | undefined {
  return classifyAvailability(excerpt, featureName, productNames, true);
}

function escapeRegexLiteral(text: string): string {
  return text.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, '\\$&');
}

function classifyAvailability(
  excerpt: string,
  featureName: string | undefined,
  productNames: readonly string[] = [],
  preserveActiveBeta = false
): ResearchFeatureAvailability['stage'] | undefined {
  excerpt = contrastedRelease(excerpt, featureName)?.event ?? excerpt;
  const name = featureName?.trim();
  const koreanBetaLabel = /(?:비공개|공개|제한|초대)\s*베타|(?:^|[ (（])베타\s*(?:[)）]|$)/u;
  const literalName =
    name &&
    /\b(?:beta|upcoming)\b|베타/iu.test(name) &&
    !beta.test(name.replace(/베타/gu, '')) &&
    !koreanBetaLabel.test(name) &&
    !planned.test(name) &&
    !upcomingLabel.test(name) &&
    escapeRegexLiteral(name);
  const withoutFeatureName = literalName
    ? excerpt.replace(
        new RegExp(
          String.raw`(?<![\p{L}\p{N}])${literalName}(?=(?:은|는|이|가|을|를|의|에|에서|도|와|과|으로|로|만)?(?![\p{L}\p{N}]))`,
          'iu'
        ),
        'feature'
      )
    : excerpt;
  const capabilityClause = /\b(?:lets|allows|enables|helps) \b[^.!?]*?\b(?:for when|to be|so that)\b/iu.exec(
    withoutFeatureName
  );
  const capabilityStatement = capabilityClause
    ? withoutFeatureName.slice(
        0,
        capabilityClause.index + capabilityClause[0].search(/\b(?:for when|to be|so that)\b/iu)
      )
    : withoutFeatureName;
  const eventDescription = reportedEvent.exec(capabilityStatement);
  const availabilityClause = eventDescription
    ? capabilityStatement.slice(0, eventDescription.index)
    : capabilityStatement;
  const [priorPhase, nextPhase, ...otherPhases] = availabilityClause.split(contrast);
  const sharesHistoricalSubject =
    priorPhase &&
    nextPhase &&
    otherPhases.length === 0 &&
    historicalBeta.test(priorPhase) &&
    confirmsGeneralRelease(formalReleaseTail(normalizeResearchFeatureName(nextPhase)), true);
  let text = (sharesHistoricalSubject ? nextPhase : availabilityClause)
    .replace(generalAvailabilityTransition, 'reached general availability')
    .replace(betaGraduation, 'is now ')
    .replace(betaClosure, '')
    .replace(betaTransition, '')
    .replace(/\b(?:with support for|(?:generat|publish|manag|test|track)\w*) beta (?:releases|versions|builds)\b/iu, '')
    .replace(
      /(?:(?:공개|비공개)\s+)?베타\s*(?:버전|빌드|릴리스)(?:을|를)\s*(?:관리|검색|비교|추적|필터링|테스트)/gu,
      ''
    )
    .replace(/\b(?:released|launched) (?:versions|builds|records|releases)\b/iu, '')
    .replace(
      /\b((?:find|view|filter|search for|track|review|manage) (?:recently |previously )?)(?:released|launched|shipped)(?=\s+\p{L})/giu,
      '$1'
    );
  if (released.test(text) || availableToEveryone.test(text)) {
    text = text.replace(historicalBeta, '').replace(followsEarlierStage, '');
  }
  text = withoutHandledItemTiming(text, featureName);
  const capability = /\b(?:lets|allows|enables|helps) \b/iu.exec(text);
  const phaseText = capability ? text.slice(0, capability.index) : text;
  const capabilityText = capability ? text.slice(capability.index) : '';
  const explicitlyReleased =
    released.test(phaseText) || availableToEveryone.test(phaseText) || introducedToEveryone.test(phaseText);
  const statedDate =
    explicitlyReleased || /\bavailable as of\b/iu.test(phaseText)
      ? readClaimedEventDate(sharesHistoricalSubject ? availabilityClause : phaseText)
      : undefined;
  if (
    planned.test(phaseText) ||
    plannedAvailability.test(phaseText) ||
    delayedAvailability.test(phaseText) ||
    prospectiveAvailability.test(phaseText) ||
    (tentativeRollout.test(phaseText) &&
      (/\b(?:future|upcoming|next)\b/iu.test(phaseText) || quotedDateRange(phaseText) !== undefined)) ||
    developmentStatus.test(phaseText) ||
    koreanPlannedDecision.test(phaseText) ||
    (numericDate.test(phaseText) && koreanEffectiveAccess.test(phaseText)) ||
    projectedEvent.test(phaseText) ||
    unavailableYet.test(phaseText) ||
    plannedBeta.test(phaseText) ||
    roadmapStatement.test(phaseText) ||
    capabilityLaunchForecast.test(capabilityText) ||
    launchesSoon.test(phaseText) ||
    announcedUpcomingLaunch.test(phaseText) ||
    aspirationalLaunch.test(phaseText) ||
    plannedReleaseTrain.test(phaseText) ||
    intendedLaunch.test(phaseText) ||
    pendingLaunch.test(phaseText) ||
    futureReadiness.test(phaseText) ||
    upcomingLabel.test(phaseText) ||
    isDatedAnnouncement(phaseText) ||
    (!explicitlyReleased && isNamedCapabilityForecast(phaseText, featureName)) ||
    (statedDate && statedDate[0] > Date.now()) ||
    ((numericDate.test(text) || koreanDayMonth.test(text)) && /(?:출시|공개|제공|지원)\s*(?:됩니다|합니다)/u.test(text))
  ) {
    return preserveActiveBeta && betaInMixedAvailability(phaseText, featureName) ? 'LIMITED_BETA' : 'PLANNED';
  }
  if (
    beta.test(phaseText) ||
    betaCapabilityLabel.test(phaseText) ||
    betaHeadingLabel.test(phaseText) ||
    betaCapabilityPhase.test(capabilityText)
  )
    return 'LIMITED_BETA';
  const explicitlyLimitedAccess =
    /\b(?:lets|allows|enables|letting|allowing|enabling) (?:only )?(?:invited|selected) [^.!?]{0,80}\b(?:use|access|participate|try)\b/iu.test(
      text
    );
  const outcome = capabilityOutcome.exec(text);
  const limitedAudience = outcome && restrictedCapabilityAudience.test(text.slice(outcome.index + outcome[0].length));
  if (
    limitsRollout(phaseText, productNames) ||
    explicitlyLimitedAccess ||
    invitedCapability.test(text) ||
    limitedAudience
  )
    return 'REVIEW_REQUIRED';
  if (withdrawnAvailability.test(phaseText) && readExcludedScope(phaseText).every(values => values.length === 0))
    return 'REVIEW_REQUIRED';
  if (explicitlyReleased) {
    if (/[?？]\s*$/u.test(availabilityClause)) return 'REVIEW_REQUIRED';
    if (statedDate === null) return 'REVIEW_REQUIRED';
    const releaseClaim = normalizeRegionAbbreviations(text)
      .replace(excludedRegion, (qualifier, region: string | undefined, audience: string | undefined) =>
        namedRegions(region ?? audience ?? '').length > 0 ? '' : qualifier
      )
      .replace(koreanExcludedRegion, '');
    return negatedRelease.test(releaseClaim) ? 'PLANNED' : 'RELEASED';
  }
}

const phaseBoundary = /(?:[,;]\s*(?:(?:and|but|while|with)\s+)?|\s+(?:and|but|while|with)\s+|(?:이며|이고|하고)\s*)/giu;
const sameFeatureSubject = /^(?:(?:it|(?:this|the) feature)\b|(?:이|해당)\s*기능)/iu;

function statementWithReportDate(statement: string, report: string): string {
  const trimmed = statement.trim();
  const reportDate = leadingDate.exec(normalizeDayFirstDate(report))?.[0];
  return reportDate && !datedEvent(trimmed) ? reportDate + trimmed : trimmed;
}

function betaInMixedAvailability(excerpt: string, featureName: string | undefined): string | undefined {
  if (!beta.test(excerpt)) return;
  const feature = featureName && normalizeResearchFeatureName(featureNameWithoutAvailabilityLabel(featureName));
  const refersToFeature = (statement: string) =>
    !feature ||
    ` ${normalizeResearchFeatureName(statement)}`
      .split(` ${feature}`)
      .slice(1)
      .some(tail => featurePredicate(feature + tail, feature) !== undefined);
  let earlierBeta: string | undefined;
  for (const boundary of excerpt.matchAll(phaseBoundary)) {
    const earlier = excerpt.slice(0, boundary.index).trim();
    const later = excerpt.slice(boundary.index + boundary[0].length).trim();
    const earlierNamesFeature = refersToFeature(earlier);
    const earlierNamesBeta = beta.test(earlier) && earlierNamesFeature;
    const laterNamesBeta =
      beta.test(later) &&
      (refersToFeature(later) || (earlierNamesFeature && sameFeatureSubject.test(later.replace(availabilityLead, ''))));
    if (!earlierNamesBeta && !laterNamesBeta) continue;
    const earlierStage = classifyAvailability(earlier, featureName);
    const laterStage = classifyAvailability(later, featureName);
    if (laterNamesBeta && earlierStage === 'PLANNED' && laterStage === 'LIMITED_BETA')
      return statementWithReportDate(later, earlier);
    if (earlierNamesBeta && earlierStage === 'LIMITED_BETA' && laterStage === 'PLANNED') earlierBeta = earlier;
  }
  return earlierBeta;
}

function limitsRollout(excerpt: string, productNames: readonly string[], hasReleaseProof = false): boolean {
  const endsWithProduct = (text: string) =>
    productNames.some(name => normalizeResearchFeatureName(name) && endsWithName(text, name));
  const conditions = withoutContentSharing(excerpt, endsWithProduct)
    .replace(availabilityLead, '')
    .replace(standardPlanRestriction, '');
  const rolloutConditions = hasReleaseProof ? conditions.replace(exclusiveRoleAccess, '') : conditions;
  return (
    restrictedRolloutAudience.test(excerpt) ||
    enrollmentCap.test(excerpt) ||
    gatedReleaseAudience.test(excerpt) ||
    requiresInvitation.test(excerpt) ||
    hasUnresolvedRoleRequirement(excerpt) ||
    (!!matchAudienceDenial(excerpt) && (!hasReleaseProof || !isRoleDenialInReleaseScope(excerpt))) ||
    restrictedAvailability.test(rolloutConditions)
  );
}

function dateRange(year: number, month?: number, day?: number): readonly [number, number] | undefined {
  if (month === undefined) return [Date.UTC(year, 0, 1), Date.UTC(year, 11, 31)];
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || (day !== undefined && (day < 1 || day > last))) return;
  return [Date.UTC(year, month - 1, day ?? 1), Date.UTC(year, month - 1, day ?? last)];
}

function normalizeDayFirstDate(excerpt: string): string {
  return excerpt
    .replace(
      abbreviatedCalendarMonth,
      (value, month: string) => months.find(name => name.toLowerCase().startsWith(month.toLowerCase())) ?? value
    )
    .replace(dayFirstDate, '$2 $1, $3');
}

function isDatedAnnouncement(excerpt: string): boolean {
  const normalized = normalizeDayFirstDate(excerpt);
  const announcementDatePrefix = leadingDate.exec(normalized)?.[0];
  if (
    announcementDatePrefix &&
    reportedAvailability.test(excerpt) &&
    (released.test(excerpt) || availableToEveryone.test(excerpt))
  ) {
    const announcementDate = quotedDateRange(announcementDatePrefix);
    const announcement = normalized.slice(announcementDatePrefix.length);
    const availabilityDate = /\b(?:on|in|from|starting|beginning|as of) ([^!?]+)[.!?]?$/iu.exec(announcement)?.[1];
    const plannedDate = availabilityDate && quotedDateRange(availabilityDate);
    if (announcementDate && plannedDate && plannedDate[0] > announcementDate[1]) return true;
  }
  const start =
    /\bavailable (?:(?:to|for) [^.!?]{1,65}? )?(?:starting|beginning|from|on) (?=\d|[a-z]+\.?\s+\d|tomorrow\b|next\b)/iu.exec(
      excerpt
    );
  const pastAvailability =
    /\b(?:became|was|were|has been|have been|has become) (?:now )?(?:generally )?available\b/iu.test(excerpt);
  if (start && !pastAvailability) {
    const date = normalizeDayFirstDate(excerpt.slice(start.index + start[0].length));
    if (
      leadingDate.test(date.replace(/[.!?]$/u, ' ')) ||
      writtenDate.exec(date)?.index === 0 ||
      shortDate.test(date) ||
      weekdaySchedule.test(date) ||
      yearLastNumericDate.test(date) ||
      /^(?:tomorrow|next\b)/iu.test(date)
    )
      return true;
  }
  const isAnnouncement =
    datedIntent.test(excerpt) ||
    scheduledBetaEntry.test(excerpt) ||
    /\b(?:will|would) deliver\b/iu.test(excerpt) ||
    (!released.test(excerpt) && /\b(?:is|are|was|were) (?:expected|anticipated|projected|slated)\s/iu.test(excerpt)) ||
    futureCapability.test(excerpt) ||
    /\b(?:launches|launching|releases|releasing|rolls out|rolling out|goes live|going live|ships|shipping|debut(?:s|ing)?|arrives|is coming|are coming|to launch|to release|(?:availability|access|rollout) (?:begins|starts|opens|(?:will|would) (?:begin|start|open))|(?:is|are) due|(?:expected|anticipated|projected|slated) (?:by|for|in|on))\b/iu.test(
      excerpt
    ) ||
    /\b(?:should|could|might|may) (?:be|become) (?:generally )?(?:available|accessible)\b/iu.test(excerpt) ||
    (!released.test(excerpt) &&
      (/\b(?:announced|scheduled|set|teased)\b[^.!?]*\bfor\b/iu.test(excerpt) ||
        /\b(?:(?:planned|projected|scheduled) (?:launch|release|rollout|availability)|(?:launch|release|rollout|availability) (?:is|was) (?:targeted|planned|scheduled|projected|expected))\b/iu.test(
          excerpt
        ) ||
        /\b(?:roadmap|(?:projected|targets?|targeted|expected|anticipated)\b[^.!?]*\b(?:launch|release|rollout))\b/iu.test(
          excerpt
        ) ||
        /\b(?:plans?|planning) (?:an? |the )?[^.!?]{0,80}\b(?:launch|release|rollout|beta)\b/iu.test(excerpt) ||
        /\bpreparing [^.!?]{1,80}\bfor\s+[^.!?]{1,45}\b(?:launch|release|rollout)\b/iu.test(excerpt) ||
        /\b(?:is|are) planning to (?:release|launch|ship|add|introduce|open|roll out)\b/iu.test(excerpt) ||
        (/\b(?:expects?|anticipates?) [^.!?]{1,75}\b/iu.test(excerpt) && calendarMonth.test(excerpt)) ||
        /\b(?:announce[ds]|set|confirmed)\b[^.!?]*\b(?:launch|release|target) date\b/iu.test(excerpt) ||
        /\b(?:our|their|its|the) target (?:date )?for\b[^.!?]{1,70}\b(?:is|was)\b/iu.test(excerpt) ||
        /^coming\s/iu.test(excerpt) ||
        /^(?:the )?(?:launch|release|target) date\b/iu.test(excerpt) ||
        /\b(?:launch|release|target|rollout|availability) (?:date|window|schedule|timeline)\b/iu.test(excerpt) ||
        /(?:출시|공개|제공|지원)(?:\s*(?:일|시점)(?:을|를|은|는)?[^.!?]{0,80}(?:확정|결정|예고)|(?:가|이)\s*잡혀)/u.test(
          excerpt
        ) ||
        /(?:출시|공개|제공|지원)\s*목표\s*(?:일|시점)/u.test(excerpt)));
  const dayThenMonth = new RegExp(
    '\\b\\d{1,2}(?:st|nd|rd|th)?(?:\\s+of)?\\s+(?:' + months.join('|') + '|' + abbreviatedMonths + ')\\b',
    'iu'
  );
  return (
    isAnnouncement &&
    (!!quotedDateRange(excerpt) ||
      yearLastNumericDate.test(excerpt) ||
      shortCalendarDate.test(excerpt) ||
      dayThenMonth.test(excerpt) ||
      calendarMonth.test(excerpt) ||
      weekdaySchedule.test(excerpt) ||
      futureTiming.test(excerpt))
  );
}

function quotedDateRange(excerpt: string): readonly [number, number] | undefined {
  const text = normalizeDayFirstDate(excerpt);
  const dayNumber = (day: string | undefined) => (day === undefined ? undefined : Number(day));
  const monthNumber = (name: string) => months.findIndex(month => month.toLowerCase() === name.toLowerCase()) + 1;
  const ranges = [
    ...Array.from(text.matchAll(/\bQ([1-4])\s+(20\d{2})\b/giu), date => {
      const month = (Number(date[1]) - 1) * 3;
      const year = Number(date[2]);
      return [Date.UTC(year, month, 1), Date.UTC(year, month + 3, 0)] as const;
    }),
    ...Array.from(text.matchAll(new RegExp(numericDate, 'gu')), date =>
      dateRange(Number(date[1] ?? date[4]), Number(date[2] ?? date[5]), dayNumber(date[3] ?? date[6]))
    ),
    ...Array.from(text.matchAll(new RegExp(writtenDate, 'gi')), date =>
      dateRange(Number(date[3]), monthNumber(date[1]!), dayNumber(date[2]))
    ),
  ];
  if (ranges.length === 0) {
    const year = /\b(?:in|as of) (20\d{2})\b|\bfor (20\d{2})(?=\s*(?:[.!?,;]|$))|\b(20\d{2})년/iu.exec(text);
    return year ? dateRange(Number(year[1] ?? year[2] ?? year[3])) : undefined;
  }
  if (ranges.some(range => !range)) return;
  return [Math.min(...ranges.map(range => range![0])), Math.max(...ranges.map(range => range![1]))];
}

export function normalizeResearchFeatureName(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}+#]+/gu, ' ')
    .trim();
}

const translatedOperation = new Map([
  ['내보내기', 'export'],
  ['가져오기', 'import'],
]);

export function matchesResearchFeatureName(proposal: string, evidence: string): boolean {
  const canonicalName = (name: string) =>
    normalizeResearchFeatureName(name)
      .split(' ')
      .map(word => translatedOperation.get(word) ?? word)
      .join(' ');
  return canonicalName(proposal) === canonicalName(evidence);
}

export function featureNameWithoutAvailabilityLabel(name: string): string {
  return (
    name
      .trim()
      .replace(/\s*\((?:ga|general availability)\)$/iu, '')
      .replace(/^upcoming (?:feature|release|launch)\s*[:：]\s*/iu, '')
      .replace(featurePlatformLabel, '')
      .replace(/\s*[(（]([^()（）]+)[)）]$/u, (label, content: string) => {
        const normalized = normalizeResearchFeatureName(content);
        return normalized === 'beta' || (betaLabel.test(normalized) && /(?:beta|early access|베타)$/u.test(normalized))
          ? ''
          : label;
      }) || name
  );
}

function featurePredicate(clause: string, feature: string): string | undefined {
  for (const suffix of ['', '은', '는', '이', '가', '을', '를', ' feature', ' 기능', ' 기능은', ' 기능이', ' 기능을']) {
    const named = `${feature}${suffix}`;
    if (clause === named) return '';
    if (clause.startsWith(`${named} `)) {
      const rest = clause.slice(named.length + 1);
      if (!/^(?:feature|기능(?:은|이|을)?)(?: |$)/u.test(rest)) return rest;
    }
  }
}

const leadingDate =
  /^(?:(?:on |in |from |as of |(?:starting|beginning|effective)(?: on| as of)? )?(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|Q[1-4] \d{4}|[a-z]+(?: \d{1,2},?)? \d{4}|\d{4}|\d{4}년\s*\d{1,2}월\s*\d{1,2}일)[:,\s]+)/iu;

const supportedPlatforms = researchApplicationPlatforms + '|ios|ipados|android|macos|windows|linux|chrome ?os|the web';
const featurePlatformLabel = new RegExp(
  String.raw`\s+(?:\((${supportedPlatforms})\)|(?:for|on) (${supportedPlatforms}))$`,
  'iu'
);
export function platformInResearchFeatureName(name: string): string | undefined {
  const match = featurePlatformLabel.exec(name.trim());
  return match?.[1] ?? match?.[2];
}
const platformList =
  '(?:(?:both|either) )?(?:the )?((' +
  supportedPlatforms +
  ')(?:(?:\\s*,\\s*(?:(?:and|or)\\s+)?|\\s*/\\s*|\\s+(?:(?:and|or)\\s+)?)(?:(?:for|on) )?(?:the )?(?:' +
  supportedPlatforms +
  '))*)\\b';
const platformQualifier = new RegExp(
  '\\b(?:(?:(?:only|exclusively)(?: (?:available|accessible|offered|supported))? )?(?:for|on|across)|supports?(?: only)?|only supports?|exclusive to|limited to|restricted to) ' +
    platformList +
    '(?: only\\b)?',
  'giu'
);
const denial = String.raw`(?:(?:not|no longer|(?:isn|aren|wasn|weren)[’']t) (?:yet )?(?:available|offered|supported)|unavailable|unsupported)`;
const subjectlessDenial = new RegExp(`^${denial}\\s`, 'iu');
const deniesOutsideRegion = new RegExp(String.raw`\b${denial} outside\b`, 'iu');
const excludedPlatform = new RegExp(
  '\\b(?:' +
    denial +
    " (?:for|on)|(?:does not|doesn’t|doesn't) support|(?:withdrawn|removed|discontinued) from) " +
    platformList,
  'giu'
);
const platformName = new RegExp('\\b(?:' + supportedPlatforms + ')\\b', 'giu');
function normalizePlatform(name: string): string {
  return name
    .toLowerCase()
    .replace(/^(ios|android) app$/u, '$1')
    .replace(/^chrome os$/u, 'chromeos');
}
const platformAudience = new RegExp(String.raw`\b(?:only )?${platformList} ${roleList}`, 'giu');
const platformAudienceQualifier = new RegExp(String.raw`\b(?:to|for) (?:all )?${platformAudience.source}`, 'giu');
const excludedPlatformAudience = new RegExp(
  platformAudience.source +
    String.raw` (?:are not (?:yet )?(?:eligible|supported)|(?:cannot|can not|can't|can’t) (?:access|use|export|download)|have no access)\b`,
  'giu'
);
const universalRoleAudience = new RegExp(
  String.raw`\b(?:all|every|each) (?:${platformList} )?(?:(?:workspace|account) )?(?:admins?|administrators?|owners?|members?)\b`,
  'iu'
);
const exclusivePlatform =
  /(?:^|(?<=[.!?]\s))([\p{L}][\p{L}\p{N}.+-]*(?: [\p{L}][\p{L}\p{N}.+-]*)?) (?:is|are) (?:currently )?the (?:only|sole) supported (?:operating system|platform)s?\b/giu;
const koreanPlatformNames: Record<string, string> = {
  안드로이드: 'android',
  윈도우: 'windows',
  리눅스: 'linux',
  웹: 'the web',
  맥: 'macos',
};
const koreanPlatformName = '(?:' + supportedPlatforms + '|' + Object.keys(koreanPlatformNames).join('|') + ')';
const koreanPlatformSeparator = /(?:와|과|및|또는|,)/u;
const koreanPlatform = String.raw`(${koreanPlatformName}(?:\s*${koreanPlatformSeparator.source}\s*${koreanPlatformName})*)`;
const koreanPlatformList = (label: string) =>
  label.split(koreanPlatformSeparator).map(part => {
    const name = part.trim();
    return koreanPlatformNames[name] ?? name;
  });
const koreanPlatformQualifier = new RegExp(koreanPlatform + '\\s*(?:에서만|에서도|에서는|에서(?=\\s)|전용)', 'giu');
const koreanExcludedPlatform = new RegExp(String.raw`${koreanPlatform}\s*에서는?\s*${koreanAvailabilityDenial}`, 'giu');
const koreanExcludedRegion = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(${koreanResearchRegionPattern})\s*(?:지역\s*)?에서는?\s*${koreanAvailabilityDenial}`,
  'gu'
);
const koreanRegionalQualifier = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(${koreanResearchRegionPattern})\s*(?:지역\s*)?에서(?:는|만|도)?(?=$|[^\p{L}\p{N}])`,
  'gu'
);

function regionsFromKoreanMatches(excerpt: string, pattern: RegExp): string[] {
  return Array.from(excerpt.matchAll(pattern)).flatMap(([, label]) => {
    const region = canonicalResearchRegion(label!);
    return region ? [region] : [];
  });
}
const regionalAudience =
  /\b(?:(?:to|for) all (?:users|customers|workspaces) in|only (?:available |offered )?in|(?:available|offered) only in) ([\p{L}][\p{L} -]{1,45}?)(?=\s+(?:on|since|as of)\s+|[,.!?]|$)|\b(?:available|offered) in ([\p{L}][\p{L} -]{1,45}?) only\b/giu;
const participationRegion =
  /\b(?:users|customers|workspaces|admins|administrators|participants) in ([\p{L}][\p{L} -]{1,45}?)(?=\s+(?:can|have|are|with|on|since|as of)\s+|[,.!?]|$)/giu;
const bareRegion = /\bin ([\p{L}][\p{L} -]{1,45}?)(?=\s+(?:on|since|as of)\s+|[,.!?]|$)/giu;
const restrictedRegion = new RegExp(
  String.raw`(?:\b(?:limited|restricted|exclusive) to|${deniesOutsideRegion.source}) ([\p{L}][\p{L} -]{1,45}?)(?=\s+(?:on|since|as of)\s+|[,.!?]|$)`,
  'giu'
);
const regionAudience = '(?:the )?([\\p{L}][\\p{L} -]{1,45}?) (?:customers|users|workspaces)\\b';
const availabilityRegionAudience = new RegExp(
  '\\b(?:available|accessible|offered) (?:to|for) (?:all )?' + regionAudience,
  'giu'
);
const excludedRegion = new RegExp(
  '\\b' + denial + '(?: ' + bareRegion.source + '| (?:to|for) ' + regionAudience + ')',
  'giu'
);
const excludedPlan = new RegExp(
  String.raw`\b${denial} (?:on|for|to) (?:(?:customers|users|workspaces|members|subscribers) (?:on|with|using|of) )?(?:an? |the )?(${namedResearchPlanLabel})${planType}`,
  'giu'
);
function normalizeRegionAbbreviations(excerpt: string): string {
  return excerpt.replace(
    /\b(?:U\.S(?:\.A)?|U\.K|U\.A\.E)\b(?:\.(?=\s+(?:customers|users|workspaces)\b))?/giu,
    abbreviation => abbreviation.replace(/\./gu, '')
  );
}

function namedRegions(region: string): string[] {
  const names = region.split(/\s+(?:and|or)\s+/iu).map(canonicalResearchRegion);
  return names.every(name => name !== undefined) ? names : [];
}

function readScope(excerpt: string, includeParticipation = false) {
  const positiveKoreanExcerpt = excerpt.replace(koreanExcludedRegion, '');
  const korean = quotedKoreanScope(positiveKoreanExcerpt);
  const availablePlatforms = excerpt.replace(excludedPlatform, '').replace(excludedPlatformAudience, '');
  const platforms = [
    ...Array.from(availablePlatforms.matchAll(platformQualifier)).flatMap(
      match => match[1]?.toLowerCase().match(platformName) ?? []
    ),
    ...Array.from(availablePlatforms.matchAll(platformAudience)).flatMap(
      match => match[1]?.toLowerCase().match(platformName) ?? []
    ),
    ...Array.from(excerpt.matchAll(exclusivePlatform)).map(match => match[1]!.toLowerCase()),
    ...Array.from(excerpt.replace(koreanExcludedPlatform, '').matchAll(koreanPlatformQualifier)).flatMap(match =>
      koreanPlatformList(match[1]!)
    ),
  ].map(normalizePlatform);
  const availablePlans = excerpt.replace(excludedPlan, '');
  const plans = [
    ...[standardPlanRestriction, passiveRequiredPlan, participationPlan].flatMap(pattern =>
      Array.from(availablePlans.matchAll(pattern), match => normalizeResearchFeatureName(match[1]!))
    ),
    ...korean.plans,
  ].filter(plan => !isUniversalResearchPlanLabel(plan));

  const regionsIn = (excerpt: string, pattern: RegExp) =>
    Array.from(excerpt.matchAll(pattern)).flatMap(match =>
      (match[1] ?? match[2])!
        .split(/\s+(?:and|or)\s+/iu)
        .map(region => normalizeResearchFeatureName(region).replace(/^the /u, ''))
    );
  const geographicScope = normalizeRegionAbbreviations(excerpt).replace(excludedRegion, '');
  const regions = [
    ...regionsIn(geographicScope, regionalAudience).map(region => canonicalResearchRegion(region) ?? region),
    ...(includeParticipation
      ? regionsIn(geographicScope, participationRegion).map(region => canonicalResearchRegion(region) ?? region)
      : []),
    ...[bareRegion, restrictedRegion].flatMap(pattern =>
      Array.from(geographicScope.matchAll(pattern)).flatMap(match => namedRegions(match[1]!))
    ),
    ...Array.from(geographicScope.matchAll(availabilityRegionAudience)).flatMap(match => namedRegions(match[1]!)),
    ...Array.from(geographicScope.matchAll(regionNamedByAudience), ([, audience]) =>
      audienceRegions.get(audience!.toLowerCase())!
    ),
    ...korean.regions,
    ...regionsFromKoreanMatches(positiveKoreanExcerpt, koreanRegionalQualifier),
  ];
  return [new Set(platforms), new Set(plans), new Set(regions)] as const;
}

function readExcludedScope(excerpt: string): string[][] {
  const platforms = Array.from(excerpt.matchAll(excludedPlatform)).flatMap(
    match => match[1]?.toLowerCase().match(platformName)?.map(normalizePlatform) ?? []
  );
  return [
    [
      ...platforms,
      ...Array.from(excerpt.matchAll(excludedPlatformAudience)).flatMap(
        match => match[1]?.toLowerCase().match(platformName)?.map(normalizePlatform) ?? []
      ),
      ...Array.from(excerpt.matchAll(koreanExcludedPlatform)).flatMap(match =>
        koreanPlatformList(match[1]!).map(normalizePlatform)
      ),
    ],
    Array.from(excerpt.matchAll(excludedPlan), match => normalizeResearchFeatureName(match[1]!)),
    [
      ...Array.from(normalizeRegionAbbreviations(excerpt).matchAll(excludedRegion)).flatMap(match =>
        namedRegions((match[1] ?? match[2])!)
      ),
      ...regionsFromKoreanMatches(excerpt, koreanExcludedRegion),
    ],
  ];
}

function normalizeAudienceRole(name: string): string {
  const role = name.toLowerCase().replace(/s$/u, '');
  const excludedRole = /^non[- ](.+)$/u.exec(role)?.[1];
  if (excludedRole) return `non-${normalizeAudienceRole(excludedRole)}`;
  if (role === 'admin' || role === 'administrator') return 'administrator';
  return /^(?:owner|member|(?:api )?developer|employee|contractor|guest|design partner)$/u.test(role) ? role : 'all';
}

function matchAudienceRoles(roles: string): string[] {
  const english = Array.from(roles.matchAll(roleWords), ([role]) => normalizeAudienceRole(role!));
  const korean = roles.match(/관리자|소유자|멤버|구성원|사용자/gu) ?? [];
  return [...english, ...korean.map(role => koreanAccessRoles[role as keyof typeof koreanAccessRoles])];
}

function matchAudienceDenial(statement: string): RegExpExecArray | null {
  const claim = statement.replace(availabilityLead, '');
  return (
    deniedAudience.exec(claim) ??
    deniedAudienceByPredicate.exec(claim) ??
    audienceException.exec(claim) ??
    koreanAudienceDenial.exec(claim)
  );
}

function readDeniedRoles(statement: string): string[] {
  const roles = matchAudienceDenial(statement)?.[1];
  return roles ? matchAudienceRoles(roles) : [];
}

function isRoleDenialInReleaseScope(statement: string): boolean {
  return readDeniedRoles(statement).some(role => role !== 'all') && !/\b(?:until|yet)\b|아직|까지는/iu.test(statement);
}

function platformRoles(excerpt: string, platform: string): string[] {
  return Array.from(excerpt.replace(excludedPlatformAudience, '').matchAll(platformAudience)).flatMap(match => {
    const platforms = (match[1]?.toLowerCase().match(platformName) ?? []).map(normalizePlatform);
    if (!platforms.includes(platform)) return [];
    return matchAudienceRoles(match[3]!);
  });
}

const roleFirst = new RegExp(
  String.raw`\b${roleList} (?:can|may|has access|have access|is eligible|are eligible)\b`,
  'giu'
);
const accessFirst = new RegExp(
  String.raw`\b(?:(?:available|accessible|offered|open) (?:only )?(?:to|for)|allow(?:s|ing)?|enabl(?:e|es|ing)|let(?:s|ting)?) (?:(?:only|all|every|each) )?${roleList}`,
  'giu'
);
const releaseRole = new RegExp(
  String.raw`\b(?:released|launched|shipped|rolled out) [^.!?]{1,80}?\b(?:to|for) (?:(?:only|all|every|each) )?${roleList}`,
  'giu'
);
const privilege = String.raw`(?:privileges?|permissions?|role|rights)\b`;
const requiredRole = new RegExp(
  String.raw`\b(?:requires?|needs?) (?:an? |the )?${roleList}(?: ${privilege}|(?=[.!?]?\s*$))`,
  'iu'
);
const requiredPrivilege = new RegExp(
  String.raw`^(?:(?:an?|the) )?${roleList} ${privilege} (?:is|are) (?:required|needed)\b`,
  'iu'
);
const qualifiedRoleRequirement = new RegExp(
  String.raw`\b(?:requires?|needs?) (?:an? |the )?${roleList} (?:who|whose|that|with|without)\b`,
  'iu'
);
const statedPrivilegeRequirement = new RegExp(
  String.raw`\b(?:(?:requires?|needs?) (?:[\p{L}-]+ ){1,5}${privilege}|(?:[\p{L}-]+ ){1,5}${privilege} (?:is|are) (?:required|needed)\b)`,
  'giu'
);
const exclusiveRoleAccess = new RegExp(String.raw`^only ${roleList} (?:can|may) (?!be\b)[\p{L}-]+\b`, 'iu');
const explicitFeatureAccess = new RegExp(
  String.raw`\b(?:(?:is|are|became|become) (?:now |generally )?(?:available|accessible|offered|open)|(?:available|accessible|offered|open) (?:only )?(?:to|for)|(?:can|may) ${accessAction}|(?:has|have) access|(?:is|are) eligible)\b`,
  'iu'
);
const koreanRoleClaim = new RegExp(
  String.raw`(?:^|[^\p{L}])(?:워크스페이스\s*|계정\s*)?${koreanRoleList}(?:만|에게만|에게|은|는|이|가)(?=\s)[^.!?]{0,85}?(?:수\s*있|가능|허용|제공)`,
  'u'
);
const koreanAccessRoles = { 관리자: 'administrator', 소유자: 'owner', 멤버: 'member', 구성원: 'member', 사용자: 'all' };

function readRequiredRoles(statement: string): string[] {
  const claim = statement.replace(availabilityLead, '');
  const roles = (requiredRole.exec(claim) ?? requiredPrivilege.exec(claim) ?? exclusiveRoleAccess.exec(claim))?.[1];
  return roles ? matchAudienceRoles(roles) : [];
}

function hasUnresolvedRoleRequirement(statement: string): boolean {
  return (
    qualifiedRoleRequirement.test(statement) ||
    [...statement.matchAll(statedPrivilegeRequirement)].some(
      ([requirement]) => readRequiredRoles(requirement).length === 0
    )
  );
}

function statedAccessRoles(statement: string): string[] {
  const named = [roleFirst, accessFirst, releaseRole].flatMap(pattern =>
    Array.from(statement.matchAll(pattern)).flatMap(match => matchAudienceRoles(match[1]!))
  );
  named.push(...readRequiredRoles(statement));
  return [...new Set([...named, ...matchAudienceRoles(koreanRoleClaim.exec(statement)?.[1] ?? '')])];
}

function addressesAllRoles(statement: string): boolean {
  return [unrestrictedAudience, universalAccess, koreanUniversalAccess].some(pattern => {
    const audience = pattern.exec(statement)?.[0];
    return audience && !/\b(?:accounts?|workspaces?)\b|워크스페이스/iu.test(audience);
  });
}

function rolesOnPlatform(statement: string, roles: string[], platforms: Iterable<string>): string[] {
  const qualified = [...platforms].flatMap(platform => platformRoles(statement, platform));
  return qualified.length > 0 ? qualified : roles;
}

function supportsPlatformRoles(claim: string, evidence: readonly string[], requireNamedAccessEvidence = true): boolean {
  const claimScopes = attachedAvailabilityScopes(claim, true);
  const claims = releaseScopeStatements(claim, true).flatMap((statement, index) => {
    const scope = claimScopes[index]!;
    const unrestricted = addressesAllRoles(statement);
    const explicitRoles = unrestricted ? ['all'] : statedAccessRoles(statement);
    const betaAudience = explicitRoles.length
      ? []
      : matchAudienceRoles(betaAudienceRoles.exec(statement)?.[1] ?? '').filter(role => role !== 'all');
    const roles = explicitRoles.length ? explicitRoles : betaAudience;
    if (readScope(statement, true)[0].size === 0 && roles.length === 0) return [];
    return scopeCombinations(scope).map(combination => ({
      statement,
      combination,
      roles,
      unrestricted,
      betaAudienceOnly: betaAudience.length > 0,
    }));
  });
  if (claims.length === 0) return true;

  const citations = evidence.map(excerpt => {
    const scopes = attachedAvailabilityScopes(excerpt, true);
    return releaseScopeStatements(excerpt, true).flatMap((statement, index) => {
      const denied = readDeniedRoles(statement);
      const named = denied.length > 0 ? [] : statedAccessRoles(statement);
      if (
        denied.length === 0 &&
        (negatedRelease.test(statement) ||
          (!released.test(statement) && !explicitFeatureAccess.test(statement) && named.length === 0))
      )
        return [];
      const unrestricted =
        denied.length === 0 &&
        (addressesAllRoles(statement) || (named.length === 0 && /\bgenerally available\b/iu.test(statement)));
      return [
        {
          statement,
          scope: scopes[index]!,
          roles: unrestricted ? ['all'] : named.filter(role => role !== 'all'),
          requires: denied.length === 0 ? readRequiredRoles(statement) : [],
          denied,
        },
      ];
    });
  });
  return claims.every(({ statement, combination, roles: namedRoles, unrestricted, betaAudienceOnly }) => {
    const [platform] = combination;
    const claimed = !platform || unrestricted ? namedRoles : rolesOnPlatform(statement, namedRoles, [platform]);
    const available = citations.flatMap(citation => {
      const statements = citation.filter(({ scope, denied, requires }) =>
        combination.every(
          (value, index) =>
            value === null ||
            scope[index]!.size === 0 ||
            (denied.length || requires.length
              ? scopeValuesOverlap(scope[index]!, [value], index)
              : coversScopeValue(scope[index]!, value, index))
        )
      );
      const requirements = statements.filter(({ requires }) => requires.length > 0);
      const grants = statements
        .filter(({ requires }) => requires.length === 0)
        .flatMap(({ statement, scope, roles }) => rolesOnPlatform(statement, roles, platform ? [platform] : scope[0]));
      const roles = requirements.length
        ? requirements[0]!.requires.filter(
            role =>
              (grants.length === 0 || grants.includes('all') || grants.includes(role)) &&
              requirements.every(({ requires }) => requires.includes(role))
          )
        : grants;
      const denied = statements.flatMap(statement => statement.denied);
      return roles.length > 0 || requirements.length > 0 || denied.length > 0
        ? [{ roles, denied, namesPlatform: !!platform && statements.some(({ scope }) => scope[0].has(platform)) }]
        : [];
    });
    const specific = available.filter(({ namesPlatform }) => namesPlatform);
    const applicable = specific.length > 0 ? specific : available;
    const denied = available.flatMap(candidate => candidate.denied);
    if (
      denied.length > 0 &&
      (unrestricted ||
        denied.some(
          role =>
            role === 'all' ||
            claimed.includes(role) ||
            (role.startsWith('non-') && claimed.some(claimedRole => role !== `non-${claimedRole}`))
        ))
    )
      return false;
    const roles = applicable.flatMap(candidate => candidate.roles);
    if (applicable.length === 0) return betaAudienceOnly || !requireNamedAccessEvidence || claimed.length === 0;
    return roles.includes('all') || (claimed.length > 0 && claimed.every(role => roles.includes(role)));
  });
}

function readExclusiveScope(excerpt: string) {
  const explicitlyExclusive = /\b(?:only|exclusively|exclusive to|limited to|restricted to)\b/iu;
  const exclusiveMatches = (pattern: RegExp) =>
    [...excerpt.matchAll(pattern)].some(([match]) => explicitlyExclusive.test(match));
  return [
    exclusiveMatches(platformQualifier) ||
      exclusiveMatches(platformAudience) ||
      excerpt.search(exclusivePlatform) >= 0 ||
      [...excerpt.matchAll(koreanPlatformQualifier)].some(([match]) => /에서만|전용/u.test(match)),
    excerpt.search(standardPlanRestriction) >= 0 || excerpt.search(passiveRequiredPlan) >= 0,
    exclusiveMatches(regionalAudience) || excerpt.search(restrictedRegion) >= 0,
  ] as const;
}

export function researchAvailabilityStatements(excerpt: string): string[] {
  return Array.from(sentences.segment(maskCalendarAbbreviationStops(excerpt))).flatMap(({ index, segment }) =>
    excerpt.slice(index, index + segment.length).split(contrast)
  );
}

function scopeCombinations(scope: ReturnType<typeof readScope>): Array<Array<string | null>> {
  return scope.reduce<Array<Array<string | null>>>(
    (scopes, values) => scopes.flatMap(scope => (values.size ? [...values] : [null]).map(value => [...scope, value])),
    [[]]
  );
}

function coversScopeCombinations(
  claimed: ReturnType<typeof readScope>,
  evidence: ReturnType<typeof readScope>[],
  unrestricted: boolean[] = []
): boolean {
  if (claimed.filter(values => values.size > 0).length < 2) return true;
  return scopeCombinations(claimed).every(combination =>
    evidence.some(scope =>
      combination.every(
        (value, index) => value === null || unrestricted[index] || coversScopeValue(scope[index]!, value, index)
      )
    )
  );
}

function scopeValueIncludes(scope: string, value: string, dimension: number): boolean {
  return scope === value || (dimension === 2 && researchRegionIncludes(scope, value));
}

function coversScopeValue(values: Iterable<string>, value: string, dimension: number): boolean {
  return [...values].some(scope => scopeValueIncludes(scope, value, dimension));
}

function scopeValuesOverlap(
  first: ReadonlySet<string> | readonly string[],
  second: ReadonlySet<string> | readonly string[],
  dimension: number
): boolean {
  const otherValues = [...second];
  return [...first].some(value =>
    otherValues.some(other => (dimension === 2 ? researchRegionsOverlap(value, other) : value === other))
  );
}

const joinedScopeQualifier = /,?\s+(?:and|or)\s+(?=(?:on|for|in|under)\s+)/giu;

function releaseScopeStatements(excerpt: string, includeParticipation: boolean): string[] {
  return researchAvailabilityStatements(excerpt).flatMap(statement => {
    const joins = [...statement.matchAll(joinedScopeQualifier)];
    const parts: string[] = [];
    let start = 0;
    for (const [index, join] of joins.entries()) {
      const left = statement.slice(start, join.index);
      const next = join.index + join[0].length;
      const right = statement.slice(next, joins[index + 1]?.index);
      const leftScope = readScope(left, includeParticipation);
      const rightScope = readScope(right, includeParticipation);
      // A qualifier of a second dimension can apply to the entire list.
      const sharedDimensions = leftScope.filter((values, dim) => values.size > 0 && rightScope[dim]!.size > 0);
      if (sharedDimensions.length < 2) continue;
      parts.push(left);
      start = next;
    }
    parts.push(statement.slice(start));
    return parts;
  });
}

function attachedAvailabilityScopes(
  excerpt: string,
  includeParticipation = false,
  claimedScope?: ReturnType<typeof readScope>
) {
  const scope = readScope(excerpt, includeParticipation);
  const parts = releaseScopeStatements(excerpt, includeParticipation);
  const statements = parts.map(statement => readScope(statement, includeParticipation));
  // Apply standalone qualifiers within one event and preserve the combinations already stated together.
  const attached = scope.map((values, index) =>
    statements.some(statement => statement[index]!.size > 0 && statement.filter(part => part.size > 0).length > 1)
      ? new Set<string>()
      : values
  );
  const claims = claimedScope && {
    scope: claimedScope,
    excluded: readExcludedScope(excerpt),
    exclusive: readExclusiveScope(excerpt),
  };
  return statements.map((statement, row) => {
    const valuesFor = (dimension: number) => {
      const values = statement[dimension]!.size > 0 ? statement[dimension]! : attached[dimension]!;
      if (!claims || claims.exclusive[dimension] || !universalScope[dimension]!.test(parts[row]!)) return values;
      const coveredClaims = [...claims.scope[dimension]!].filter(
        value => !scopeValuesOverlap([value], claims.excluded[dimension]!, dimension)
      );
      return new Set([...values, ...coveredClaims]);
    };
    return [valuesFor(0), valuesFor(1), valuesFor(2)] as const;
  });
}

function scopeAllowsRelease(
  releases: readonly string[],
  earlier: string,
  canNarrowUnknownScope = false,
  roleEvidence = releases
): boolean {
  const before = readScope(earlier, true);
  const scopes = releases.map(release => readScope(release));
  const exclusions = releases.map(release => readExcludedScope(release));
  const after = before.map((_, index) => new Set(scopes.flatMap(scope => [...scope[index]!])));
  const excluded = before.map((_, index) => exclusions.flatMap(scope => scope[index]!));
  const coversDimensions = after.every((values, index) => {
    const previous = before[index]!;
    const denied = excluded[index]!;
    if (denied.length && (!previous.size || scopeValuesOverlap(denied, previous, index))) return false;
    if (!values.size) return true;
    if (!previous.size) return canNarrowUnknownScope && !universalScope[index]!.test(earlier);
    return [...previous].every(value => coversScopeValue(values, value, index));
  });
  if (!coversDimensions) return false;
  if (!supportsPlatformRoles(earlier, roleEvidence)) return false;
  const currentScopes = releases.flatMap(release => attachedAvailabilityScopes(release));
  const unrestricted = after.map(values => values.size === 0);
  return attachedAvailabilityScopes(earlier, true).every(scope =>
    coversScopeCombinations(scope, currentScopes, unrestricted)
  );
}

function conflictsWithReleaseScope(release: string, condition: string): boolean {
  const mentioned = readScope(condition, true);
  const excluded = readExcludedScope(condition);
  return readScope(release, true).some(
    (verified, index) =>
      verified.size > 0 &&
      ([...mentioned[index]!].some(value => !coversScopeValue(verified, value, index)) ||
        [...verified].some(value => coversScopeValue(excluded[index]!, value, index)) ||
        universalScope[index]!.test(condition))
  );
}

function withoutReleaseScope(excerpt: string): string {
  const normalized = normalizeRegionAbbreviations(excerpt);
  const withoutScope = normalized
    .replace(regionalAudience, '')
    .replace(availabilityRegionAudience, (match, region: string) => (namedRegions(region).length > 0 ? '' : match))
    .replace(bareRegion, (match, region: string) => (namedRegions(region).length > 0 ? '' : match))
    .replace(restrictedRegion, (match, region: string) => (namedRegions(region).length > 0 ? '' : match))
    .replace(platformAudienceQualifier, '')
    .replace(excludedPlatformAudience, '')
    .replace(platformAudience, '')
    .replace(platformQualifier, '')
    .replace(excludedPlatform, '')
    .replace(excludedPlan, '')
    .replace(exclusivePlatform, '')
    .replace(koreanExcludedPlatform, '')
    .replace(koreanExcludedRegion, '')
    .replace(koreanRegionalQualifier, '')
    .replace(koreanPlatformQualifier, '')
    .replace(standardPlanRestriction, '')
    .replace(passiveRequiredPlan, '')
    .replace(participationPlan, '');
  return normalized === withoutScope ? excerpt : withoutScope;
}

export function hasResearchAvailabilityScope(excerpt: string): boolean {
  return (
    withoutReleaseScope(excerpt) !== excerpt || readRequiredRoles(excerpt).length > 0 || !!matchAudienceDenial(excerpt)
  );
}

const universalScope = [
  /\b(?:all|every)\s+(?:(?:supported|available|major)\s+)?(?:platforms?|devices?)\b|(?:모든|전체)\s*(?:플랫폼|기기)/iu,
  /\b(?:all|every)\s+(?:(?:supported|available)\s+)?(?:plans?|tiers?)\b|(?:모든|전체)\s*(?:플랜|요금제)/iu,
  /\b(?:worldwide|globally|(?:all|every) (?:regions?|countries|markets?))\b|전\s*세계|(?:모든|전체)\s*(?:국가|지역)/iu,
] as const;

function scopeContextsOverlap(
  first: ReturnType<typeof readScope>,
  second: ReturnType<typeof readScope>,
  exceptDimension?: number
): boolean {
  return first.every(
    (values, index) =>
      index === exceptDimension ||
      values.size === 0 ||
      second[index]!.size === 0 ||
      scopeValuesOverlap(values, second[index]!, index)
  );
}

export function researchReleaseDenialOverlaps(claim: string, evidence: string): boolean {
  const available = readScope(evidence, true);
  const excluded = readExcludedScope(researchAvailabilityStatements(evidence).slice(-1)[0] ?? evidence);
  const scopeOfDenial = (dimension: 0 | 1 | 2) => {
    const specific = excluded[dimension]!;
    return specific.length > 0 ? new Set(specific) : available[dimension];
  };
  return scopeContextsOverlap(readScope(claim, true), [scopeOfDenial(0), scopeOfDenial(1), scopeOfDenial(2)]);
}

function hasContradictoryScope(excerpts: readonly string[], corroboration = excerpts): boolean {
  const scopeFacts = (quotes: readonly string[]) =>
    quotes
      .flatMap(researchAvailabilityStatements)
      .filter(statement => !formerAccess(statement) && !historicalBeta.test(statement))
      .map(statement => {
        const deniedRoles = readDeniedRoles(statement);
        return {
          scope: readScope(statement, true),
          excluded: readExcludedScope(statement),
          exclusive: readExclusiveScope(statement),
          universal: universalScope.map(pattern => pattern.test(statement)),
          grantedRoles: deniedRoles.length > 0 ? [] : statedAccessRoles(statement).filter(role => role !== 'all'),
          deniedRoles,
        };
      });
  const disagreesWith = (restrictions: ReturnType<typeof scopeFacts>, affirmations: ReturnType<typeof scopeFacts>) =>
    restrictions.some(restriction =>
      affirmations.some(affirmation => {
        const roleConflict = affirmation.grantedRoles.some(
          role => restriction.deniedRoles.includes(role) || restriction.deniedRoles.includes('all')
        );
        if (roleConflict && scopeContextsOverlap(restriction.scope, affirmation.scope)) return true;
        return affirmation.scope.some((values, index) => {
          const denialDisagrees = restriction.excluded[index]!.some(
            value =>
              [...values].some(available => scopeValueIncludes(value, available, index)) ||
              (corroboration !== excerpts &&
                affirmation.universal[index] &&
                !affirmations.some(
                  exception =>
                    coversScopeValue(exception.excluded[index]!, value, index) &&
                    scopeContextsOverlap(exception.scope, affirmation.scope, index)
                ))
          );
          const disagrees =
            denialDisagrees ||
            (restriction.exclusive[index] &&
              (affirmation.universal[index] ||
                [...values].some(value => !coversScopeValue(restriction.scope[index]!, value, index))));
          return disagrees && scopeContextsOverlap(restriction.scope, affirmation.scope, index);
        });
      })
    );
  const facts = scopeFacts(excerpts);
  if (corroboration === excerpts) return disagreesWith(facts, facts);
  const otherFacts = scopeFacts(corroboration);
  return disagreesWith(facts, otherFacts) || disagreesWith(otherFacts, facts);
}

export function assertsUnsupportedReleaseConditions(
  summary: string,
  current: readonly ResearchAnchor[],
  requireNamedAccessEvidence = true
): boolean {
  const attributable = current.filter(anchor => anchor.productScope === 'TARGET');
  if (
    !supportsPlatformRoles(
      summary,
      attributable.map(anchor => anchor.excerpt),
      requireNamedAccessEvidence
    )
  )
    return true;
  const availableScope = attributable.map(anchor => readScope(anchor.excerpt, true));
  const claimsUniversalRole = universalRoleAudience.test(summary);
  if (
    claimsUniversalRole &&
    !attributable.some(
      ({ excerpt }) =>
        (universalRoleAudience.test(excerpt) || addressesAllRoles(excerpt)) && supportsPlatformRoles(summary, [excerpt])
    )
  )
    return true;
  const claimsGeneralAvailability =
    /\b(?:generally available|available (?:to|for) everyone)\b/iu.test(summary) ||
    koreanUniversalAccess.test(summary) ||
    availableToEveryone.test(summary) ||
    universalAccess.test(summary) ||
    claimsUniversalRole ||
    /\bfree (?:to|for) (?:everyone|all (?:customers|users|workspaces))\b/iu.test(summary);
  if (
    claimsGeneralAvailability &&
    !attributable.some(
      ({ excerpt }) =>
        /\b(?:generally available|general availability)\b/iu.test(excerpt) ||
        unrestrictedAudience.test(excerpt) ||
        universalAccess.test(excerpt) ||
        (claimsUniversalRole && universalRoleAudience.test(excerpt)) ||
        koreanUniversalAccess.test(excerpt)
    )
  )
    return true;
  const exclusiveClaims = readExclusiveScope(summary);
  const verifiedExclusiveScope = attributable.map(anchor => readExclusiveScope(anchor.excerpt));
  const assertedScope = readScope(summary, true);
  const claimedExclusions = readExcludedScope(summary);
  const suppliedExclusions = attributable.map(anchor => readExcludedScope(anchor.excerpt));
  const verifiedScopes = attributable.flatMap(({ excerpt }) =>
    attachedAvailabilityScopes(excerpt, true, assertedScope)
  );
  const unsupportedScope = assertedScope.some((values, index) => {
    const available = new Set(availableScope.flatMap(scope => [...scope[index]!]));
    const universalClaim = universalScope[index]!;
    const claimsUniversalScope = universalClaim.test(summary);
    const omitsScope = claimsGeneralAvailability && !values.size;
    if (claimsUniversalScope || omitsScope) {
      const applicable = availableScope.map(scope => scopeContextsOverlap(assertedScope, scope, index));
      if (
        claimsUniversalScope &&
        !attributable.some((anchor, anchorIndex) => applicable[anchorIndex] && universalClaim.test(anchor.excerpt))
      )
        return true;
      if (
        suppliedExclusions.some(
          (scope, anchorIndex) =>
            applicable[anchorIndex] && scope[index]!.some(value => !claimedExclusions[index]!.includes(value))
        )
      )
        return true;
    }
    if (omitsScope && available.size) return true;
    if (exclusiveClaims[index] && values.size > 0) {
      if (values.size !== available.size) return true;
      if (
        !availableScope.some(
          (scope, anchorIndex) =>
            verifiedExclusiveScope[anchorIndex]![index] && [...values].every(value => scope[index]!.has(value))
        )
      )
        return true;
    }
    if (values.size > 0) {
      const applicableExclusions = attributable.flatMap(({ excerpt }) =>
        releaseScopeStatements(excerpt, true)
          .filter(statement => scopeContextsOverlap(assertedScope, readScope(statement, true), index))
          .flatMap(statement => readExcludedScope(statement)[index]!)
      );
      if (
        [...values].some(value =>
          applicableExclusions.some(
            excluded =>
              scopeValueIncludes(excluded, value, index) ||
              (index === 2 &&
                researchRegionsOverlap(value, excluded) &&
                !coversScopeValue(claimedExclusions[index]!, excluded, index))
          )
        )
      )
        return true;
    }
    return [...values].some(
      value =>
        !coversScopeValue(available, value, index) &&
        !verifiedScopes.some(
          scope => scopeContextsOverlap(assertedScope, scope, index) && coversScopeValue(scope[index]!, value, index)
        )
    );
  });
  if (unsupportedScope) return true;
  if (
    claimedExclusions.some((excluded, index) =>
      excluded.some(
        value =>
          availableScope.some(scope => scope[index]!.has(value)) ||
          !suppliedExclusions.some(
            (scope, anchorIndex) =>
              scope[index]!.includes(value) ||
              (verifiedExclusiveScope[anchorIndex]![index] && availableScope[anchorIndex]![index]!.size > 0)
          )
      )
    )
  )
    return true;
  return attachedAvailabilityScopes(summary, true).some(scope => !coversScopeCombinations(scope, verifiedScopes));
}

type ScopedReleaseEvidence = AvailabilityEvent & { conditions?: readonly ResearchAnchor[] };

export function researchReleaseScopeText(event: ScopedReleaseEvidence): string {
  return [
    event.scopeExcerpt ?? event.eventExcerpt,
    ...(event.conditions ?? []).map(condition => condition.excerpt),
  ].join(' ');
}

type ScopedAvailabilityStatement = {
  statement: string;
  subjectStatement: string;
  excerpt: string;
  audience: string;
  scope: ReturnType<typeof readScope>;
};

export function researchScopedAvailabilityStatements(
  excerpt: string,
  separateFacts?: (clause: string) => Array<
    Pick<ScopedAvailabilityStatement, 'statement' | 'subjectStatement'> & {
      startsNewSubject?: boolean;
    }
  >
): ScopedAvailabilityStatement[] {
  let precedingScope: Pick<ScopedAvailabilityStatement, 'excerpt' | 'scope'> | undefined;
  let precedingAudience: Pick<ScopedAvailabilityStatement, 'statement' | 'scope'> | undefined;
  return researchAvailabilityStatements(excerpt)
    .flatMap(statement => statement.split(releaseClauseBoundary))
    .flatMap(clause => {
      const facts = separateFacts ? separateFacts(clause) : [{ statement: clause, subjectStatement: clause }];
      return facts.map(({ statement, subjectStatement, startsNewSubject }) => {
        if (startsNewSubject) {
          precedingScope = undefined;
          precedingAudience = undefined;
        }
        const statedScope = readScope(statement, true);
        const preceding =
          precedingScope && scopeContextsOverlap(statedScope, precedingScope.scope) ? precedingScope : undefined;
        const [platforms, plans, regions] = statedScope;
        const scope = [
          platforms.size ? platforms : (preceding?.scope[0] ?? platforms),
          plans.size ? plans : (preceding?.scope[1] ?? plans),
          regions.size ? regions : (preceding?.scope[2] ?? regions),
        ] as const;
        const usesInheritedScope = preceding && statedScope.some((values, index) => !values.size && scope[index]!.size);
        const excerpt = usesInheritedScope ? `${preceding.excerpt} ${statement}` : statement;
        if (statedScope.some(values => values.size > 0)) precedingScope = { excerpt, scope };
        const unrestricted = addressesAllRoles(statement);
        if (unrestricted || statedAccessRoles(statement).length > 0) precedingAudience = { statement, scope };
        const audience =
          !unrestricted &&
          matchAudienceRoles(statement).length === 0 &&
          precedingAudience &&
          scopeContextsOverlap(scope, precedingAudience.scope)
            ? precedingAudience.statement
            : statement;
        return { statement, subjectStatement, excerpt, audience, scope };
      });
    });
}

export function supportsScopedReleaseFact(
  claim: Pick<ScopedAvailabilityStatement, 'excerpt' | 'audience'> &
    Partial<Pick<ScopedAvailabilityStatement, 'scope'>>,
  anchor: ResearchAnchor & Pick<ScopedAvailabilityStatement, 'audience' | 'scope'>,
  requireNamedAccessEvidence = true
): boolean {
  const roles = matchAudienceRoles(anchor.audience);
  const claimRoles = matchAudienceRoles(claim.audience);
  if (
    roles.some(role => role !== 'all') &&
    !addressesAllRoles(anchor.audience) &&
    (addressesAllRoles(claim.audience) || claimRoles.length === 0 || !claimRoles.every(role => roles.includes(role)))
  )
    return false;
  const assertedScope = claim.scope ?? readScope(claim.excerpt, true);
  return (
    anchor.scope.every(
      (values, index) =>
        values.size === 0 ||
        (assertedScope[index]!.size > 0 &&
          [...assertedScope[index]!].every(value => coversScopeValue(values, value, index)))
    ) && !assertsUnsupportedReleaseConditions(claim.excerpt, [anchor], requireNamedAccessEvidence)
  );
}

export function assertsUnsupportedReleaseScope(
  summary: string,
  current: readonly ResearchAnchor[],
  releaseEvidence: readonly ScopedReleaseEvidence[],
  featureName: string,
  productNames: readonly string[]
): boolean {
  const releaseScopes = releaseEvidence.map(event => ({
    event,
    anchor: { ...event.anchor, excerpt: researchReleaseScopeText(event) },
  }));
  if (
    !supportsPlatformRoles(
      summary,
      releaseScopes.map(({ anchor }) => anchor.excerpt)
    )
  )
    return true;
  if (assertsUnsupportedReleaseConditions(summary, current)) return true;
  const attributable = current.filter(anchor => anchor.productScope === 'TARGET');
  const availabilityDate = (statement: string) => {
    const statesAvailability =
      /\b(?:became|(?:has|had) become|(?:was|were) made) available\b|\bavailable (?:since|as of)\b/iu.test(statement);
    if (statesAvailability || classifyResearchFeatureAvailability(statement, undefined, productNames) === 'RELEASED')
      return readClaimedEventDate(statement);
  };
  const claimedDates = researchAvailabilityStatements(summary).map(availabilityDate);
  if (claimedDates.includes(null)) return true;
  if (
    claimedDates
      .filter(date => date !== null && date !== undefined)
      .some(
        ([first, last]) =>
          !releaseScopes.some(({ event, anchor }) => {
            const date = effectiveEventDate(event);
            return (
              !!date && date[0] >= first && date[1] <= last && !assertsUnsupportedReleaseConditions(summary, [anchor])
            );
          }) &&
          !attributable.some(anchor => {
            if (assertsUnsupportedReleaseConditions(summary, [anchor])) return false;
            return researchAvailabilityStatements(anchor.excerpt).some(statement => {
              const date = availabilityDate(statement);
              return !!date && date[0] >= first && date[1] <= last;
            });
          })
      )
  )
    return true;
  const limitsIn = (text: string) => {
    const hasUsageLimit = usageLimit.test(text);
    const englishQuantities = Array.from(text.matchAll(usageQuantity));
    const koreanUnits = { 행: 'row', 건: 'item', 개: 'item', 회: 'use' };
    const koreanQuantities = Array.from(text.matchAll(koreanUsageQuantity));
    return [
      ...englishQuantities.flatMap((match, index) => {
        if (!hasUsageLimit) return [];
        const [, count, unit, qualifiers] = match;
        const parts = Array.from(qualifiers!.matchAll(usageQualifier), ([, interval, qualifier, total]) =>
          normalizeUsageInterval(interval, qualifier ?? total!)
        );
        const suffix = text.slice(match.index + match[0].length);
        const unknown = unrecognizedDenominator.exec(suffix)?.[1];
        if (unknown) parts.push(`per ${unknown.trim().toLowerCase().replace(/\s+/gu, ' ')}`);
        const previous = englishQuantities[index - 1];
        const start = previous ? previous.index + previous[0].length : 0;
        const prefix = text.slice(start, match.index);
        const leading = Array.from((previous ? prefix.replace(trailingCadence, '') : prefix).matchAll(leadingCadence));
        const cadence = (trailingCadence.exec(suffix)?.[1] ?? leading[leading.length - 1]?.[1])?.toLowerCase();
        if (cadence) parts.push(usageCadence[cadence as keyof typeof usageCadence]);
        const scope = [...new Set(parts)].sort((a, b) => a.localeCompare(b, 'en')).join(' ');
        return [`${count!.replace(/,/gu, '')} ${unit!.toLowerCase().replace(/s$/u, '')} ${scope}`];
      }),
      ...koreanQuantities.flatMap((match, index) => {
        if (!hasUsageLimit) return [];
        const [, count, unit] = match;
        const previous = koreanQuantities[index - 1];
        const start = previous ? previous.index + previous[0].length : 0;
        const context = koreanQuantities.length === 1 ? text : text.slice(start, match.index);
        const period = koreanUsagePeriod(context);
        return [`${count!.replace(/,/gu, '')} ${koreanUnits[unit as keyof typeof koreanUnits]} ${period}`];
      }),
      ...Array.from(text.matchAll(expiryDuration), ([, count, unit]) => {
        const word = expiryNumberWords.indexOf(count!.toLowerCase());
        const duration = word >= 0 ? String(word + 1) : count!.replace(/,/gu, '');
        return `${duration} ${unit!.toLowerCase().replace(/s$/u, '')} expiry`;
      }),
    ];
  };
  const scopedQuotas = (excerpt: string) =>
    researchScopedAvailabilityStatements(excerpt).flatMap(({ statement, excerpt, audience, scope }) => {
      const limits = limitsIn(statement);
      const unlimited = unlimitedUsage.test(statement);
      return limits.length === 0 && !unlimited ? [] : [{ statement, excerpt, audience, scope, limits, unlimited }];
    });
  const claims = scopedQuotas(summary);
  if (claims.length === 0) return false;
  const products = productNames.map(normalizeResearchFeatureName);
  const normalizedFeature = normalizeResearchFeatureName(featureName);
  const quotaEvidence = attributable.flatMap(anchor =>
    scopedQuotas(anchor.excerpt)
      .filter(({ statement }) => {
        if (!conditionAppliesToRelease(statement)) return false;
        if (
          researchQuoteNamesFeature(statement, featureName, productNames) ||
          findFeatureRelease(statement, featureName, productNames)
        )
          return true;
        const subject = citedFeatureSubject({ ...anchor, excerpt: statement }, products);
        return (
          (!subject || isFeatureObject(featurePredicate(subject, normalizedFeature))) &&
          releaseScopes.some(({ anchor }) => anchor.excerpt.includes(statement))
        );
      })
      .map(quota => ({ ...anchor, ...quota }))
  );
  const limitUnitAndPeriod = (limit: string) => limit.slice(limit.indexOf(' ') + 1);
  return claims.some(claim => {
    const applicable = quotaEvidence.filter(anchor => supportsScopedReleaseFact(claim, anchor, false));
    const available = new Set(applicable.flatMap(anchor => anchor.limits));
    return (
      (claim.unlimited && (available.size > 0 || !applicable.some(anchor => anchor.unlimited))) ||
      claim.limits.some(
        limit =>
          !available.has(limit) ||
          [...available].some(other => other !== limit && limitUnitAndPeriod(other) === limitUnitAndPeriod(limit))
      )
    );
  });
}

const capabilityOutcome =
  /,\s+(?:allowing|enabling|letting|(which (?:allows?|enables?|lets?)))\s+|(?<!\s)\s+and\s+(?:allows?|enables?|lets?)\s+/iu;
function beforeCapabilityOutcome(excerpt: string): string {
  const outcome = capabilityOutcome.exec(excerpt);
  if (!outcome) return excerpt;
  const capability = excerpt.slice(outcome.index + outcome[0].length);
  if (restrictedCapabilityAudience.test(capability)) return excerpt;
  if (outcome[1]) {
    if (
      /\b(?:only|except|unless|requires?|limited|restricted|invited|eligible)\b/iu.test(capability) ||
      hasResearchAvailabilityScope(capability) ||
      usageLimit.test(capability)
    )
      return excerpt;
  }
  return excerpt.slice(0, outcome.index);
}

// A missing date and an explicitly invalid date carry different evidence.
function readClaimedEventDate(excerpt: string): readonly [number, number] | null | undefined {
  const text = normalizeDayFirstDate(
    withoutReleaseScope(beforeCapabilityOutcome(excerpt)).replace(generalAudienceQualifier, '').trim()
  );
  const prefix = leadingDate.exec(text)?.[0];
  const eventText = prefix ? text.slice(prefix.length) : text;
  // Dates belonging to supported records or eligible users do not date a rollout.
  const suffix = releaseDateAtEnd.exec(eventText);
  const dateCanDescribeRelease = suffix && !/\bwith support for\b/iu.test(eventText.slice(0, suffix.index));
  const dayOfEvent =
    dateCanDescribeRelease && releaseDateWords.test(normalizeResearchFeatureName(suffix[0])) ? suffix[0] : undefined;
  const periodOfEvent = releasePeriodAtEnd.exec(eventText);
  const eventPeriod =
    periodOfEvent && !/\bwith support for\b/iu.test(eventText.slice(0, periodOfEvent.index))
      ? periodOfEvent[0]
      : undefined;
  const bareDate = /\b(?:available|released|launched|shipped|rolled out|went live) ([^.!?]+)[.!?]?$/iu
    .exec(eventText)?.[1]
    ?.trim();
  const dateWithoutPreposition =
    bareDate && leadingDate.exec(bareDate + ' ')?.[0].trim() === bareDate ? bareDate : undefined;
  const eventDateText = dayOfEvent ?? eventPeriod ?? dateWithoutPreposition;
  const eventDate = eventDateText ? (quotedDateRange(eventDateText) ?? null) : undefined;
  if (eventDate === null) return null;
  const reportsRelease = reportedAvailability.test(text) && (released.test(text) || availableToEveryone.test(text));
  if (prefix) return reportsRelease && eventDate ? eventDate : (quotedDateRange(prefix) ?? null);
  if (eventDate) return eventDate;
  const koreanDate = /\b(20\d{2}년\s*\d{1,2}월\s*\d{1,2}일)(?:에)?(?=\s)/u.exec(text);
  if (koreanDate) return quotedDateRange(koreanDate[1]!) ?? null;
}

function datedEvent(excerpt: string): readonly [number, number] | undefined {
  return readClaimedEventDate(excerpt) ?? undefined;
}

type EventChronology = {
  eventExcerpt: string;
  titleReleaseDate?: ReturnType<typeof datedEvent>;
};

function effectiveEventDate(event: EventChronology) {
  return datedEvent(event.eventExcerpt) ?? event.titleReleaseDate;
}

function conditionAppliesToRelease(excerpt: string, release?: EventChronology): boolean {
  const date = readClaimedEventDate(excerpt);
  const releaseDate = release && effectiveEventDate(release);
  return date !== null && (!date || (date[0] <= Date.now() && (!releaseDate || date[1] >= releaseDate[0])));
}

function isFutureResearchDate(excerpt: string): boolean {
  const date = datedEvent(excerpt);
  return !!date && date[0] > Date.now();
}

function containingResearchStatements(excerpt: string, source: NormalizedResearchSource | undefined): string[] {
  if (!source) return [];
  const quote = normalizeReviewedResearchText(excerpt);
  return [
    ...new Set(
      [source.title, source.snippet, ...source.extraSnippets]
        .flatMap(passage => researchAvailabilityStatements(normalizeReviewedResearchText(passage)))
        .filter(statement => statement.includes(quote))
        .map(statement => statement.trim())
    ),
  ];
}

export function researchConditionContext(excerpt: string, source: NormalizedResearchSource | undefined) {
  const statements = containingResearchStatements(excerpt, source);
  if (statements.length <= 1) return statements[0] ?? excerpt;
}

export function researchConditionContextApplies(
  excerpt: string,
  source: NormalizedResearchSource | undefined,
  release?: EventChronology
): boolean {
  return (
    conditionAppliesToRelease(excerpt, release) &&
    containingResearchStatements(excerpt, source).every(statement => conditionAppliesToRelease(statement, release))
  );
}

export function researchConditionContextPrecedes(
  excerpt: string,
  source: NormalizedResearchSource | undefined,
  release: EventChronology
): boolean {
  if (researchEvidencePrecedes(excerpt, release)) return true;
  const statements = containingResearchStatements(excerpt, source);
  return statements.length > 0 && statements.every(statement => researchEvidencePrecedes(statement, release));
}

export function researchReleasesForCondition(
  releases: readonly ScopedReleaseEvidence[],
  excerpt: string,
  sourceId: string
): readonly ScopedReleaseEvidence[] {
  const scope = readScope(excerpt, true);
  const overlapping = releases.filter(event =>
    scopeContextsOverlap(scope, readScope(researchReleaseScopeText(event), true))
  );
  const sameSource = overlapping.filter(event => event.anchor.sourceId === sourceId);
  return sameSource.length ? sameSource : overlapping.length ? overlapping : releases;
}

export function researchEffectiveEvidence(excerpt: string): string {
  const statements = researchAvailabilityStatements(excerpt);
  const effective = statements.filter(statement => conditionAppliesToRelease(statement));
  return effective.length === statements.length ? excerpt : effective.join(' ');
}

export function hasDatedResearchEvidence(excerpt: string): boolean {
  return datedEvent(excerpt) !== undefined;
}

export function researchEvidencePrecedes(earlier: string | EventChronology, later: EventChronology): boolean {
  const earlierDate = typeof earlier === 'string' ? datedEvent(earlier) : effectiveEventDate(earlier);
  const laterDate = effectiveEventDate(later);
  return !!earlierDate && !!laterDate && earlierDate[1] < laterDate[0];
}

const releaseStateAuxiliary = '(?:is|are|was|were|has been|have been) (?:now )?';
const passiveReleaseVerb = '(?:officially )?(?:released|launched)';
const passivePublisherRelease = new RegExp(`^${releaseStateAuxiliary}${passiveReleaseVerb} by `, 'u');
const koreanReleaseEnding = '(?:했|됐|되었)(?:습니다|다|어요)';
const formalReleasePredicate = new RegExp(
  String.raw`^(?:${releaseStateAuxiliary}(?:generally available|${passiveReleaseVerb})|(?:was|were|has been|have been) made (?:generally )?available|(?:became|has become) generally available|${completedGoLive.source}|${currentGoLive.source}|(?:(?:has|have) )?(?:now )?(?:reached|entered) general availability|(?:정식(?:으로)? )?(?:출시|공개)${koreanReleaseEnding}|정식(?:으로)? (?:제공|오픈)${koreanReleaseEnding})`,
  'u'
);
const releaseObject = new RegExp(
  String.raw`^(?:(?:has|have) )?(?:now )?(?:(?:officially )?(?:released|launched|shipped|rolled out|introduced)|announced the general availability of|${completedRollout.source}) (?:its |the |our )?(.+)$`,
  'u'
);
const releaseDateLead = 'on|from|as of|since|(?:starting|beginning|effective)(?: on| as of)?';
const releaseDateAtEnd = new RegExp(String.raw`\b(?:${releaseDateLead}) ([^.!?]+(?:\.\d{1,2}){0,2})[.!?]?$`, 'iu');
const releaseDateWords = new RegExp(
  String.raw`^(?:${releaseDateLead}) (?:20\d{2} \d{1,2}(?: \d{1,2})?|[a-z]+(?: \d{1,2})? 20\d{2}|20\d{2}년 \d{1,2}월 \d{1,2}일)$`,
  'u'
);

const releasePeriod = String.raw`in (?:(?:${months.join('|')}) )?20\d{2}`;
const releasePeriodAtEnd = new RegExp(String.raw`\b${releasePeriod}[.!?]?$`, 'iu');
const releasePeriodWords = new RegExp(`^${releasePeriod}$`, 'iu');

function confirmsGeneralRelease(tail: string | undefined, knownPastRelease = false): boolean {
  if (tail === undefined) return false;
  const remaining = withoutReleaseScope(tail)
    .replace(generalAudienceQualifier, '')
    .replace(betaClosure, '')
    .replace(/\band (?:is |are )?no longer in (?:(?:private|public|limited|closed) )?beta$/u, '')
    .trim();
  return (
    remaining === '' ||
    releaseDateWords.test(remaining) ||
    (knownPastRelease && releasePeriodWords.test(remaining)) ||
    earlierStageTail.test(remaining) ||
    releaseUsageQualifier.test(remaining) ||
    /^with support for (?!.*\b(?:only|workspaces|customers|users|admins|administrators|partners|participants)\b).+$/u.test(
      remaining
    )
  );
}

function formalReleaseTail(predicate: string): string | undefined {
  const statement = predicate
    .replace(betaGraduation, 'is now ')
    .replace(betaClosure, '')
    .trimStart()
    .replace(/^20\d{2}년 \d{1,2}월 \d{1,2}일(?:에)? /u, '')
    .replace(/^(?:모든|전체) (?:고객|사용자|워크스페이스)(?:에게|에) /u, '');
  const transition = generalAvailabilityTransition.exec(statement);
  if (transition?.index === 0) return statement.slice(transition[0].length).trim();
  const match = formalReleasePredicate.exec(statement);
  if (match) return statement.slice(match[0].length).trim();
  if (availableToEveryone.test(statement)) {
    const available = /^(?:is|are|was|were|became|has become|has been|have been) (?:now )?available /u.exec(statement);
    if (available) return statement.slice(available[0].length);
  }
}

const koreanEveryone =
  /(?:^| )(?:이제 )?(?:(?:모든|전체) (?:고객|사용자|워크스페이스)(?:이|가|은|는)|누구나|누구든지)(?= )/u;
const koreanOpenAccess = /^(?:이제 )?(?:사용|이용)할 수 있(?:습니다|다|어요)$/u;

// 날짜가 없으면 베타보다 나중인지 알 수 없으므로 출시 소식으로 읽지 않는다.
function announcesKoreanRelease(statement: string, featureName: string, productNames: readonly string[]): boolean {
  const date = datedEvent(statement);
  if (!date || date[0] > Date.now()) return false;
  const text = normalizeSentence(statement).replace(/(?:^| )20\d{2}년 \d{1,2}월 \d{1,2}일(?:에)?(?= )/u, '');
  const predicateOf = (sentence: string) => {
    const subject = afterProduct(sentence.trim(), productNames.map(normalizeResearchFeatureName).filter(Boolean));
    return subject && featurePredicate(subject, normalizeResearchFeatureName(featureName));
  };
  const release = predicateOf(text);
  if (release && formalReleasePredicate.exec(release)?.[0] === release) return true;
  return koreanEveryone.test(text) && koreanOpenAccess.test(predicateOf(text.replace(koreanEveryone, '')) ?? '');
}

function findFeatureReleaseForProduct(excerpt: string, featureName: string, productName: string): string | undefined {
  const product = normalizeResearchFeatureName(productName);
  const feature = normalizeResearchFeatureName(featureName);
  if (!product || !feature) return;

  const clauses = (contrastedRelease(excerpt, featureName)?.event ?? excerpt).split(contrast);
  if (clauses.length > 1 && (clauses.length !== 2 || !historicalBeta.test(clauses[0]!))) return;
  if (clauses.length === 2) {
    const betaSubject = afterProduct(normalizeSentence(clauses[0]!), [product]);
    const betaPredicate = betaSubject && featurePredicate(betaSubject, feature);
    const releaseClause = normalizeResearchFeatureName(clauses[1]!);
    if (
      betaPredicate &&
      /^(?:was|were) (?:previously )?in\b/u.test(betaPredicate) &&
      historicalBeta.test(betaPredicate) &&
      confirmsGeneralRelease(formalReleaseTail(releaseClause), true)
    ) {
      const datedPrefix = leadingDate.exec(normalizeDayFirstDate(clauses[0]!))?.[0] ?? '';
      return datedPrefix + clauses[1]!.trimStart();
    }
  }
  return clauses.find(clause => {
    if (announcesKoreanRelease(clause, featureName, [productName])) return true;
    if (classifyResearchFeatureAvailability(clause, featureName, [productName]) !== 'RELEASED') return false;
    const datedClause = normalizeDayFirstDate(beforeCapabilityOutcome(clause.trim()))
      .replace(leadingDate, '')
      .replace(/(?<![\d.])\b100(?:\.0+)?\s*(?:%|percent|per cent)(?= of )/giu, '100 percent');
    const text = normalizeResearchFeatureName(
      datedClause.replace(generalAvailabilityLabel, '').replace(earlierStageLead, '')
    );
    const productSubject = ['', '의', '은', '는', '이', '가']
      .map(suffix => `${product}${suffix} `)
      .find(prefix => text.startsWith(prefix));
    if (!productSubject) {
      const predicate = featurePredicate(text, feature);
      if (!predicate) return false;
      const passiveRelease = passivePublisherRelease.test(predicate);
      const target = (passiveRelease ? [' by '] : [' in ', ' on '])
        .map(preposition => preposition + product)
        .find(name => predicate.includes(name));
      if (!target) return false;
      const targetIndex = predicate.indexOf(target);
      if (targetIndex < 0) return false;
      const suffix = predicate.slice(targetIndex + target.length);
      return (
        (!suffix || suffix.startsWith(' ')) &&
        confirmsGeneralRelease(formalReleaseTail(`${predicate.slice(0, targetIndex)}${suffix}`))
      );
    }

    const clauseAfterProduct = text
      .slice(productSubject.length)
      .replace(/^s /u, '')
      .replace(
        /^(?:(?:is|are) pleased to announce|announces) the general availability of /u,
        'announced the general availability of '
      )
      .replace(/^announced (?:that )?(?!the general availability of )/u, '')
      .replace(/^(?:confirmed|reported|said) (?:that )?/u, '')
      .replace(/^20\d{2}년 \d{1,2}월 \d{1,2}일(?:에)? /u, '');
    const closure = betaClosure.exec(clauseAfterProduct);
    const releaseStatement =
      closure?.index === 0
        ? clauseAfterProduct.slice(closure[0].length).trimStart().replace(/^and /u, '')
        : clauseAfterProduct;
    const predicate = featurePredicate(releaseStatement, feature);
    if (
      predicate &&
      confirmsGeneralRelease(
        formalReleaseTail(predicate),
        /^(?:became|has become|has been|have been|was|were)\b/u.test(predicate) ||
          predicate.search(completedGoLive) === 0
      )
    )
      return true;
    const betaRelease =
      /^(?:(?:has|have) )?moved (.+?) out of (?:(?:private|public|limited|closed) )?beta and made it (.+)$/u.exec(
        releaseStatement
      );
    const madeAvailable = betaRelease
      ? betaRelease[1] + ' ' + betaRelease[2]
      : /^(?:(?:has|have) )?made (?:its |the |our )?(.+)$/u.exec(releaseStatement)?.[1];
    if (madeAvailable) {
      const tail = featurePredicate(madeAvailable, feature);
      const prefix = 'generally available';
      if (tail?.startsWith(prefix) && confirmsGeneralRelease(tail.slice(prefix.length).trim())) return true;
      if (
        tail?.startsWith('available ') &&
        availableToEveryone.test(tail) &&
        confirmsGeneralRelease(tail.slice('available '.length))
      )
        return true;
    }
    const object = releaseObject.exec(releaseStatement)?.[1];
    const tail =
      object === undefined
        ? undefined
        : (featurePredicate(object, feature) ??
          (object.startsWith('new ') ? featurePredicate(object.slice(4), feature) : undefined));
    return confirmsGeneralRelease(tail, true);
  });
}

function findVerbatimFeatureRelease(
  excerpt: string,
  featureName: string,
  products: readonly string[]
): string | undefined {
  if (readClaimedEventDate(excerpt) === null) return;
  for (const product of products) {
    const proof = findFeatureReleaseForProduct(excerpt, featureName, product);
    if (proof) return proof;
  }
}

function findFeatureRelease(excerpt: string, featureName: string, products: readonly string[]): string | undefined {
  const direct = findVerbatimFeatureRelease(excerpt, featureName, products);
  if (direct) return direct;
  if (!/\b(?:and|or)\b|;/iu.test(excerpt)) return;
  const facts = researchFactsForFeature(excerpt, featureName, products);
  if (facts === excerpt) return;
  for (const clause of facts.split(releaseClauseBoundary)) {
    const quotedClause = clause.trim();
    if (!quotedClause || !excerpt.includes(quotedClause)) continue;
    const proof = findVerbatimFeatureRelease(quotedClause, featureName, products);
    if (proof) return proof;
  }
}

function titleCorroboratesRelease(title: string, release: string): boolean {
  const bodyScope = readScope(release, true);
  const titleCoversBody = readScope(title, true).every((scope, dimension) => {
    const values = bodyScope[dimension]!;
    return (
      scope.size === 0 || (values.size > 0 && [...values].every(value => coversScopeValue(scope, value, dimension)))
    );
  });
  return titleCoversBody && supportsPlatformRoles(release, [title], false) && !hasContradictoryScope([title, release]);
}

type ClassifiedExcerpt = EventChronology & {
  excerpt: string;
  releaseProof?: string;
  stage: ResearchFeatureAvailability['stage'] | undefined;
  scopeExcerpt?: string;
  separatePassage?: true;
  targetEvidence?: boolean;
  standaloneScope?: true;
  standaloneLimit?: true;
};
type AvailabilityEvent = ResearchFeatureAvailability &
  EventChronology & {
    scopeExcerpt?: string;
  };
type AvailabilityDecision = AvailabilityEvent & {
  citedAnchor: ResearchAvailabilityAnchor;
  contextAnchors?: ResearchAnchor[];
  pastReleases?: ResearchAnchor[];
  currentReleases?: Array<AvailabilityEvent & { conditions: ResearchAnchor[] }>;
  releaseScopes?: ResearchAnchor[];
  unrelatedCitationAnchors?: ResearchAnchor[];
};

function holdForUnverifiedStage(stage: ResearchAvailabilityAnchor['availabilityHold']) {
  return stage ? 'REVIEW_REQUIRED' : undefined;
}

function directlyCitesEvent({ citedAnchor, eventExcerpt }: AvailabilityDecision): boolean {
  const quote = citedAnchor.excerpt;
  return !!quote && (quote.includes(eventExcerpt) || eventExcerpt.includes(quote));
}

function latestAvailability(candidates: AvailabilityDecision[]): AvailabilityDecision | undefined {
  let selected: AvailabilityDecision | undefined;
  let selectedDate: ReturnType<typeof datedEvent>;
  for (const candidate of candidates) {
    const date = effectiveEventDate(candidate);
    const sameEvent = selected?.eventExcerpt === candidate.eventExcerpt;
    const sameSource = selected?.anchor.sourceId === candidate.anchor.sourceId;
    const strongerEvidence =
      selected &&
      sameEvent &&
      (((sameSource || selected.scopeExcerpt === candidate.scopeExcerpt) &&
        !directlyCitesEvent(selected) &&
        directlyCitesEvent(candidate)) ||
        (sameSource &&
          candidate.stage !== 'RELEASED' &&
          !!candidate.scopeExcerpt &&
          (!selected.scopeExcerpt || selected.scopeExcerpt === selected.eventExcerpt)));
    if (!selected || (date && (!selectedDate || date[0] > selectedDate[1])) || strongerEvidence) {
      selected = candidate;
      selectedDate = date;
    }
  }
  return selected;
}

function coversEarlierAvailabilityScope(
  release: AvailabilityEvent,
  earlier: AvailabilityEvent,
  scope: string,
  roleEvidence = scope
): boolean {
  // Forecasts describe what was promised. The release establishes what shipped.
  if (earlier.stage === 'PLANNED') return true;
  if (earlier.stage === 'LIMITED_BETA') {
    const prior = ` ${normalizeResearchFeatureName(earlier.scopeExcerpt ?? earlier.eventExcerpt)} `;
    const continuingCohort = release.anchor.excerpt
      .split(releaseClauseBoundary)
      .slice(1)
      .some(clause => {
        if (classifyResearchFeatureAvailability(clause) !== 'LIMITED_BETA') return false;
        const subject = normalizeResearchFeatureName(contrastingSubject(clause));
        return subject && ['in', 'for', 'among'].some(word => prior.includes(` beta ${word} ${subject} `));
      });
    if (continuingCohort) return false;
  }
  return scopeAllowsRelease(
    [scope],
    earlier.scopeExcerpt ?? earlier.eventExcerpt,
    earlier.stage === 'LIMITED_BETA' &&
      (betaGraduation.test(release.eventExcerpt) || generalAvailabilityTransition.test(release.eventExcerpt)),
    [roleEvidence]
  );
}

function currentRelease(
  release: AvailabilityEvent,
  earlier: AvailabilityEvent,
  getPublisherSource: (sourceId: string) => NormalizedResearchSource | undefined
): boolean {
  return (
    coversEarlierAvailabilityScope(release, earlier, release.scopeExcerpt ?? release.eventExcerpt) &&
    releaseFollowsHold(release, earlier, getPublisherSource)
  );
}

function releaseFollowsHold(
  release: AvailabilityEvent,
  earlier: AvailabilityEvent,
  getPublisherSource: (sourceId: string) => NormalizedResearchSource | undefined,
  requiresLinkedTransition = false
): boolean {
  const source = getPublisherSource(release.anchor.sourceId);
  if (earlier.anchor.productScope !== 'TARGET' || !source) return false;
  const earlierIsForecast = earlier.stage === 'PLANNED';

  const releaseDate = effectiveEventDate(release);
  const earlierText = normalizeDayFirstDate(earlier.eventExcerpt);
  const announcement = earlierIsForecast && reportedAvailability.exec(earlierText);
  const announcedAfterVerb =
    announcement &&
    leadingDate.exec(
      earlierText
        .slice(announcement.index + announcement[0].length)
        .trimStart()
        .replace(/[.!?]$/u, ' ')
    )?.[0];
  const announcementDateText = announcedAfterVerb || (announcement ? leadingDate.exec(earlierText)?.[0] : undefined);
  const explicitAnnouncementDate = announcementDateText ? quotedDateRange(announcementDateText) : undefined;
  const datedSchedule =
    earlierIsForecast &&
    !reportedAvailability.test(earlierText) &&
    /\b(?:launches|debuts|releases|rolls out|goes live|ships|arrives)\b/iu.test(earlierText.replace(leadingDate, ''));
  const statedDate = !!explicitAnnouncementDate || (leadingDate.test(earlierText) && !datedSchedule);
  const beforeAudience = earlierText.split(
    /\b(?:for|among) (?:invited|selected|workspace|enterprise|customers|participants|admins|users)\b/iu
  )[0]!;
  const datedBeta = earlier.stage === 'LIMITED_BETA' && datedEvent(beforeAudience);
  const earlierDate =
    explicitAnnouncementDate ??
    datedEvent(earlierText) ??
    (datedBeta || (earlierIsForecast ? quotedDateRange(earlierText) : undefined));
  if (releaseDate && earlierDate) {
    if (earlierIsForecast) {
      const afterAnnouncement = /\bafter (?:the )?announcement\b/iu.test(release.eventExcerpt);
      if (!statedDate) return afterAnnouncement || releaseDate[0] >= earlierDate[0];
      if (afterAnnouncement && releaseDate[0] === earlierDate[1]) return true;
    }
    if (releaseDate[0] > earlierDate[1]) return true;
    if (releaseDate[0] !== earlierDate[1] || releaseDate[0] !== releaseDate[1] || earlierDate[0] !== earlierDate[1]) {
      return false;
    }
  }
  // The release statement can name the earlier phase even without comparable dates.
  const event = release.eventExcerpt;
  if (
    earlierIsForecast &&
    /\b(?:after (?:the )?announcement|previously announced)\b|예고\s*(?:이후|를\s*거쳐)/iu.test(event)
  )
    return true;
  if (
    earlier.stage === 'LIMITED_BETA' &&
    !requiresLinkedTransition &&
    betaEntry.test(earlier.eventExcerpt) &&
    !betaReentry.test(earlier.eventExcerpt) &&
    (betaGraduation.test(event) || generalAvailabilityTransition.test(event))
  )
    return true;

  const transition =
    betaTransition.test(release.anchor.excerpt) ||
    betaGraduation.test(release.anchor.excerpt) ||
    betaClosure.test(release.anchor.excerpt) ||
    followsEarlierStage.test(release.anchor.excerpt) ||
    generalAvailabilityTransition.test(release.anchor.excerpt) ||
    historicalBeta.test(release.anchor.excerpt) ||
    (historicalBeta.test(earlier.eventExcerpt) &&
      /\bnow (?:generally available|available to all|released|launched)\b/iu.test(release.eventExcerpt));
  if (!transition) return false;
  if (release.anchor.sourceId === earlier.anchor.sourceId) {
    const appearsLater = [source.snippet, ...source.extraSnippets].some(passage => {
      const text = normalizeReviewedResearchText(passage);
      const earlierPosition = text.indexOf(earlier.eventExcerpt);
      return earlierPosition >= 0 && text.indexOf(release.eventExcerpt) > earlierPosition;
    });
    if (appearsLater) return true;
  }
  return false;
}

function normalizeSentence(sentence: string): string {
  return normalizeResearchFeatureName(normalizeDayFirstDate(sentence).replace(leadingDate, ''));
}

function afterProduct(sentence: string, products: readonly string[]): string | undefined {
  for (const product of products) {
    for (const suffix of ['', '의', '은', '는', '이', '가']) {
      const prefix = product + suffix + ' ';
      if (sentence.startsWith(prefix)) return sentence.slice(prefix.length).replace(/^s /u, '');
    }
  }
}

function namedResearchSubject(excerpt: string, products: readonly string[]): string | undefined {
  const subject = afterProduct(normalizeSentence(excerpt), products);
  if (!subject) return;
  const predicate = subject.search(subjectVerb);
  if (predicate > 0 && predicate <= 81) return subject.slice(0, predicate).trim();
  if (predicate === 0) {
    return /^(?:offers?|supports?|provides?|enables?)\b.{1,100}?\b(?:for|in) (?:the )?(.{1,80}?) feature$/u.exec(
      subject
    )?.[1];
  }
}

function citedFeatureSubject(anchor: ResearchAvailabilityAnchor, products: readonly string[]): string | undefined {
  return anchor.productScope === 'TARGET' ? namedResearchSubject(anchor.excerpt, products) : undefined;
}

export function sourceNameForResearchFeature(
  featureName: string,
  productNames: readonly string[],
  officialAnchors: ResearchAvailabilityAnchor[]
): string {
  if (!/\p{Script=Hangul}/u.test(featureName)) return featureName;
  const products = productNames.map(normalizeResearchFeatureName).filter(Boolean);
  const displayed = normalizeResearchFeatureName(featureName);
  const names = new Map<string, string>();
  for (const anchor of officialAnchors) {
    const stage = classifyResearchFeatureAvailability(anchor.excerpt, featureName);
    if (stage !== 'PLANNED' && stage !== 'LIMITED_BETA') continue;
    const quote = normalizeSentence(anchor.excerpt);
    if (quote.includes(displayed)) return featureName;
    const clause = afterProduct(quote, products);
    const scheduledObject =
      /^(?:(?:plans? to|expects? to|aims? to|will|is scheduled to) (?:release|launch|ship|introduce|roll out)) (?:its |the |our )?(.+?) (?:(?:on|in|by) .*\d|next (?:week|month|quarter|year))\b/u.exec(
        clause ?? ''
      )?.[1];
    const name = citedFeatureSubject(anchor, products) ?? scheduledObject;
    if (!name || /\p{Script=Hangul}/u.test(name)) continue;
    const words = name.split(' ').map(word => escapeRegexLiteral(word));
    const literal = new RegExp(
      '(?<![\\p{L}\\p{N}+#])' + words.join('[^\\p{L}\\p{N}+#]+') + '(?![\\p{L}\\p{N}+#])',
      'iu'
    ).exec(anchor.excerpt)?.[0];
    if (literal) names.set(name, literal);
  }
  // A later release can prove availability for this name only after the held quote identifies it.
  return names.size === 1 ? [...names.values()][0]! : featureName;
}

const isFeatureSubject = (predicate: string | undefined) =>
  predicate !== undefined &&
  (!predicate ||
    predicate.search(subjectVerb) === 0 ||
    betaLabel.test(predicate) ||
    /^(?:scheduled|slated|planned|projected|expected|anticipated|upcoming|coming|launching|releasing|shipping|rolling out)\b|^beta$/u.test(
      predicate
    ) ||
    /^(?:출시|공개|제공|지원|베타|개발|예정)/u.test(predicate));
const isFeatureObject = (predicate: string | undefined) =>
  predicate !== undefined &&
  (!predicate || /^(?:(?:only|exclusively) )?(?:for|on|in|to|with|next|soon|today|tomorrow)\b/u.test(predicate));

function namesResearchFeature(
  sentence: string,
  feature: string,
  products: readonly string[],
  requireProduct = false
): boolean {
  if (!feature) return false;
  const betaSubject = betaHeadingSubject.exec(sentence)?.[1];
  const heading = betaSubject !== undefined || betaHeadingLabel.test(sentence);
  const matchesNamedSubject = (predicate: string | undefined) =>
    isFeatureSubject(predicate) || (heading && isFeatureObject(predicate));
  const name = normalizeSentence(
    (betaSubject ?? sentence)
      .replace(availabilityLead, '')
      .replace(upcomingLabel, '')
      .replace(datedForecastHeading, '')
      .replace(betaHeadingLabel, '')
      .replace(/^\s*[:：]\s*/u, '')
  );
  const barePredicate = featurePredicate(name, feature);
  const inProduct = products.map(product => 'in ' + product + ' ').find(prefix => barePredicate?.startsWith(prefix));
  if (inProduct && matchesNamedSubject(barePredicate?.slice(inProduct.length))) {
    return true;
  }
  if (!requireProduct && matchesNamedSubject(barePredicate)) {
    const qualifiedBeta = /\b(?:private |public |limited )?beta in ([\p{L}\p{N} ]+?)(?= (?:as of|on|for)\b|$)/u.exec(
      barePredicate ?? ''
    );
    return (
      !qualifiedBeta ||
      products.includes(qualifiedBeta[1]!) ||
      supportedPlatforms.split('|').includes(qualifiedBeta[1]!)
    );
  }
  const subject = afterProduct(name, products);
  if (!subject) return false;
  if (matchesNamedSubject(featurePredicate(subject, feature))) return true;
  const betaObject =
    /^(?:(?:has|have) )?(?:opened|started|launched|announced|introduced) (?:an? |the )?(?:(?:private|public|limited) )?beta (?:for|of) (.+)$/u.exec(
      subject
    )?.[1];
  if (betaObject && isFeatureObject(featurePredicate(betaObject, feature))) return true;
  const returnedObject = reenteredFeature.exec(subject)?.[1];
  if (returnedObject && isFeatureObject(featurePredicate(returnedObject, feature))) return true;
  const withdrawnObject = /^(?:discontinued|withdrew|retired) (?:its |the |our )?(.+)$/u.exec(subject)?.[1];
  if (withdrawnObject && isFeatureObject(featurePredicate(withdrawnObject, feature))) return true;
  const plannedObject =
    /^(?:plans? to|will|expects? to|aims? to|is scheduled to) (?:release|launch|offer|support|ship|add|introduce|roll out) (?:its |the |our )?(.+)$/u.exec(
      subject
    )?.[1];
  if (plannedObject && isFeatureObject(featurePredicate(plannedObject, feature))) return true;
  const announcedObject =
    /^(?:(?:is|are) targeting|(?:has|have) scheduled) .+? for (.+)$/u.exec(subject)?.[1] ??
    /^(?:announced|scheduled) (?:its |the |our )?(.+?) for (?:release|launch|rollout|general availability)\b/u.exec(
      subject
    )?.[1] ??
    /^(?:announced|confirmed|set) .+?\b(?:launch|release|rollout|availability) (?:date|window|schedule) for (.+)$/u.exec(
      subject
    )?.[1];
  if (announcedObject && isFeatureObject(featurePredicate(announcedObject, feature))) return true;
  const offeredObject = /^(?:offers?|provides?|supports?) (?:its |the |our )?(.+)$/u.exec(subject)?.[1];
  return !!offeredObject && isFeatureObject(featurePredicate(offeredObject, feature));
}

export function researchQuoteNamesFeature(
  excerpt: string,
  featureName: string,
  productNames: readonly string[]
): boolean {
  const feature = normalizeResearchFeatureName(featureNameWithoutAvailabilityLabel(featureName));
  const products = productNames.map(normalizeResearchFeatureName).filter(Boolean);
  return researchAvailabilityStatements(excerpt).some(sentence => namesResearchFeature(sentence, feature, products));
}

export function researchScopeNamesOtherFeature(
  excerpt: string,
  featureName: string,
  productNames: readonly string[]
): boolean {
  const products = productNames.map(normalizeResearchFeatureName);
  const feature = normalizeResearchFeatureName(featureNameWithoutAvailabilityLabel(featureName));
  const subject = namedResearchSubject(excerpt, products)?.replace(/^(?:the|an?) /u, '');
  return (
    !!subject &&
    !isFeatureObject(featurePredicate(subject, feature)) &&
    !audienceSubject.test(subject) &&
    !genericUsageSubject.test(subject) &&
    !/^(?:only|each|every|feature|product|service|app|functionality)\b/u.test(subject)
  );
}

const fileConditionSubject = new RegExp(
  String.raw`^(?:${researchFileFormats})(?: (?:files?|exports|imports|formats?))?$`,
  'iu'
);
const platformConditionSubject = new RegExp(String.raw`^(?:${supportedPlatforms})$`, 'iu');
const accessConditionSubject =
  /^(?:(?:regional|market|platform|beta|release|feature) )?(?:access|availability|rollout|eligibility|enrollment|participation)\b/u;

export function researchFactsForFeature(excerpt: string, featureName: string, productNames: readonly string[]): string {
  const products = productNames.map(normalizeResearchFeatureName).filter(Boolean);
  const feature = normalizeResearchFeatureName(featureNameWithoutAvailabilityLabel(featureName));
  const owner = (clause: string) => {
    if (
      namesResearchFeature(clause, feature, products) ||
      findVerbatimFeatureRelease(clause, featureName, productNames)
    )
      return 'target';
    const sentence = normalizeSentence(clause);
    const namedProduct = afterProduct(sentence, products);
    const predicate = namedProduct ?? sentence;
    const verb = predicate.search(subjectVerb);
    if (verb <= 0 || verb > 81) return;
    const subject = predicate
      .slice(0, verb)
      .trim()
      .replace(/^(?:the|an?) /u, '');
    if (isFeatureObject(featurePredicate(subject, feature))) return 'target';
    if (
      audienceSubject.test(subject) ||
      genericUsageSubject.test(predicate) ||
      singularUsageSubject.test(predicate) ||
      platformConditionSubject.test(subject) ||
      accessConditionSubject.test(subject) ||
      /^(?:(?:only|each|every|there|no|these|those|we|you|they|that|which|feature|product|service|app|functionality)\b|\d)/u.test(
        subject
      ) ||
      (!namedProduct && subject.split(/ (?:and|or) /u).every(part => fileConditionSubject.test(part)))
    )
      return;
    return 'other';
  };
  const facts = researchAvailabilityStatements(excerpt)
    .flatMap(statement => statement.split(releaseClauseBoundary))
    .flatMap(clause => {
      const joins = Array.from(clause.matchAll(/,\s+(?:(?:and|or)\s+)?|\s+(?:and|or)\s+/giu));
      const parts: string[] = [];
      let start = 0;
      for (let index = 0; index < joins.length; index += 1) {
        const join = joins[index]!;
        const next = join.index + join[0].length;
        const preceding = clause.slice(start, join.index);
        const nextOwner = owner(clause.slice(next, joins[index + 1]?.index));
        if (nextOwner === 'other' || (nextOwner === 'target' && owner(preceding) === 'other')) {
          parts.push(preceding);
          start = next;
        }
      }
      return [...parts, clause.slice(start)].map(statement => ({ statement, owner: owner(statement) }));
    });
  if (!facts.some(fact => fact.owner === 'target') || !facts.some(fact => fact.owner === 'other')) return excerpt;
  let belongs = true;
  return facts
    .filter(fact => {
      if (fact.owner) belongs = fact.owner === 'target';
      return belongs;
    })
    .map(fact => fact.statement.trim())
    .filter(Boolean)
    .join('; ');
}

const frontedBetaFeature = /^for ([^,.!?]{1,80}),/iu;
const betaParticipationFeature = new RegExp(
  String.raw`\b(?:participate in|join|access|try) ${betaProgram} (?:for|of) ([^,.!?]{1,80})`,
  'iu'
);

const closingQuote = new Map([
  ['“', '”'],
  ['‘', '’'],
  ['"', '"'],
  ["'", "'"],
]);

function hasOpenQuotation(text: string): boolean {
  let end: string | undefined;
  for (const match of text.matchAll(/[“”‘’"']/gu)) {
    const mark = match[0];
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + 1);
    const afterWord = /[\p{L}\p{N}]$/u.test(before);
    // A mark inside a word or after a possible plural possessive does not prove quotation closure.
    if ((mark === '’' || mark === "'") && afterWord && (/^[\p{L}\p{N}]/u.test(after) || /s$/iu.test(before))) continue;
    if (end === mark) end = undefined;
    else if (!end && !(afterWord && (mark === '"' || mark === "'"))) end = closingQuote.get(mark);
  }
  return end !== undefined;
}

function sourceContexts(
  anchor: ResearchAvailabilityAnchor,
  source: NormalizedResearchSource,
  featureName: string,
  productNames: readonly string[],
  getPublisherSource: (sourceId: string) => NormalizedResearchSource | undefined
): ClassifiedExcerpt[] {
  const displayedFeature = normalizeResearchFeatureName(featureName);
  const products = productNames.map(normalizeResearchFeatureName).filter(Boolean);

  const citedFeature = citedFeatureSubject(anchor, products);
  const subjectFeatures =
    citedFeature && citedFeature !== displayedFeature && matchesResearchFeatureName(displayedFeature, citedFeature)
      ? [displayedFeature, citedFeature]
      : [displayedFeature];
  const namesFeature = (sentence: string, requireProduct = false) =>
    subjectFeatures.some(feature => namesResearchFeature(sentence, feature, products, requireProduct));

  const officialSource = !!getPublisherSource(source.id);
  const targetSource = !!anchor.excerpt && anchor.productScope === 'TARGET' && officialSource;
  const titledRelease = targetSource ? findFeatureRelease(source.title, featureName, productNames) : undefined;
  const datedTitle = titledRelease ? datedEvent(titledRelease) : undefined;
  const titleNamesFeature = officialSource && normalizeResearchFeatureName(source.title) === displayedFeature;
  const titledBeta =
    officialSource &&
    classifyResearchFeatureAvailability(source.title, featureName) === 'LIMITED_BETA' &&
    namesFeature(source.title);
  const titledTarget =
    titledBeta &&
    (targetSource ||
      namesFeature(source.title, true) ||
      [source.snippet, ...source.extraSnippets].some(passage => namesFeature(passage, true)));
  const betaDatedInBody = titledBeta
    ? [source.snippet, ...source.extraSnippets]
        .flatMap(passage => {
          const text = normalizeReviewedResearchText(passage);
          return Array.from(sentences.segment(maskCalendarAbbreviationStops(text)), segment =>
            text.slice(segment.index, segment.index + segment.segment.length).trim()
          );
        })
        .map(statement => betaInMixedAvailability(statement, featureName) ?? statement)
        .find(
          statement =>
            namesFeature(statement, true) &&
            classifyResearchFeatureAvailability(statement, featureName) === 'LIMITED_BETA' &&
            !!datedEvent(statement)
        )
    : undefined;
  const passages = [source.title, source.snippet, ...source.extraSnippets];
  const normalizedPassages = passages.map(passage => normalizeReviewedResearchText(passage));
  const unambiguousCitation =
    !!anchor.excerpt &&
    new Set(normalizedPassages.slice(1).filter(passage => passage.includes(anchor.excerpt))).size <= 1;
  const directReleaseProof = unambiguousCitation
    ? undefined
    : findFeatureRelease(anchor.excerpt, featureName, productNames)?.trim();
  return passages.flatMap((passage, passageIndex) => {
    const text = normalizedPassages[passageIndex]!;
    const firstQuote = anchor.excerpt ? text.indexOf(anchor.excerpt) : -1;
    const containsQuote = firstQuote >= 0;
    const segmentationInput = maskCalendarAbbreviationStops(text);
    const segments = Array.from(sentences.segment(segmentationInput));
    const parts = segments.map(item => text.slice(item.index, item.index + item.segment.length).trim());
    const quote = (start: number, end: number) =>
      text.slice(segments[start]!.index, segments[end]?.index ?? text.length).trim();
    const featureParts = parts.map(part => researchFactsForFeature(part, featureName, productNames));
    const stages = featureParts.map(
      part =>
        classifyResearchFeatureAvailability(part, featureName, productNames) ??
        (targetSource && announcesKoreanRelease(part, featureName, productNames) ? 'RELEASED' : undefined)
    );
    const betaFeatures = featureParts.map((part, index) => {
      if (stages[index] !== 'LIMITED_BETA') return;
      const statement = normalizeDayFirstDate(part).replace(leadingDate, '');
      const target = frontedBetaFeature.exec(statement)?.[1] ?? betaParticipationFeature.exec(statement)?.[1];
      if (!target) return;
      const label = normalizeResearchFeatureName(target);
      const subject = afterProduct(label, products) ?? label;
      if (subjectFeatures.some(feature => isFeatureObject(featurePredicate(subject, feature)))) return 'TARGET';
      if (audienceSubject.test(subject) || namedRegions(subject).length > 0 || subject.match(platformName)) return;
      return 'SIBLING';
    });
    const scopeParts = featureParts.map((part, index) =>
      stages[index] === 'LIMITED_BETA' ? (betaInMixedAvailability(part, featureName) ?? part) : part
    );
    const publisherSubjects = parts.map((part, index) => {
      const segment = segments[index]!;
      const directlyCited =
        anchor.productScope === 'UNCONFIRMED' &&
        !anchor.scopeOnly &&
        passageIndex > 0 &&
        firstQuote >= segment.index &&
        firstQuote + anchor.excerpt.length <= segment.index + segment.segment.length &&
        text.indexOf(anchor.excerpt, firstQuote + 1) < 0;
      return (
        (targetSource || (officialSource && directlyCited)) &&
        containsQuote &&
        unambiguousCitation &&
        index > 0 &&
        /^we\b/iu.test(normalizeDayFirstDate(part).replace(leadingDate, '')) &&
        namesFeature(parts[index - 1]!, true) &&
        !hasOpenQuotation(text.slice(0, segment.index))
      );
    });
    const releaseProofs = parts.map((part, index) => {
      if (stages[index] !== 'RELEASED') return;
      return findFeatureRelease(
        part,
        featureName,
        publisherSubjects[index] ? [...productNames, 'we'] : productNames
      )?.trim();
    });
    const related = featureParts.map(
      (part, index) =>
        betaFeatures[index] === 'TARGET' ||
        (betaFeatures[index] !== 'SIBLING' && (namesFeature(part) || !!releaseProofs[index]))
    );
    const isUsageDetail = (part: string) => {
      if (!usageLimit.test(part)) return false;
      if (
        genericUsageSubject.test(part) ||
        singularUsageSubject.test(part) ||
        /^there (?:is|are) (?:(?:an?|the) )?(?:limits?|caps?|maximum|quota)\b/iu.test(part) ||
        /^we (?:cap|limit) (?:it|use|usage|exports?|downloads?)\b/iu.test(part) ||
        /^(?:no more than\b|(?:the )?(?:(?:output|downloaded|generated|exported) )?files?\b)/iu.test(part)
      )
        return true;
      const format =
        /^(?:[Tt]he exported ([A-Z][A-Z0-9-]*)\b|(?:[Ee]ach )?([A-Z][A-Z0-9-]*) (?:files?|exports?|downloads?|rows)\b)/u.exec(
          part
        );
      const subjectFormat = (format?.[1] ?? format?.[2])?.toLowerCase();
      return !!subjectFormat && subjectFeatures.some(feature => feature.split(' ').includes(subjectFormat));
    };
    const describesRollout = (part: string) =>
      /^(?:(?:the )?(?:beta (?:testing|participation|eligibility|access|program)|program)\b|(?:regional|market|platform) (?:access|availability)\b|(?:beta )?(?:enrollment|sign[- ]?ups?|registration|(?:an )?(?:invitation|invite)s?)\b)/iu.test(
        part
      ) &&
      (limitsRollout(part, productNames) || hasResearchAvailabilityScope(part) || betaAudience.test(part));
    const isQualifier = (part: string) => {
      const lead = part.replace(availabilityLead, '');
      const statement = lead.replace(purposeLedQualifier, '');
      return (
        continuesSubject(statement) ||
        requiredPrivilege.test(statement) ||
        describesRollout(statement) ||
        qualifyingAudience.test(statement) ||
        koreanQualifyingAudience.test(statement) ||
        participationPrerequisite.test(statement) ||
        hasUnresolvedRoleRequirement(statement) ||
        statement.search(passiveRequiredPlan) === 0 ||
        !!matchAudienceDenial(statement) ||
        (subjectlessDenial.test(statement) &&
          (deniesOutsideRegion.test(statement) || hasResearchAvailabilityScope(statement))) ||
        statement.search(koreanExcludedRegion) === 0 ||
        (statement !== lead &&
          (requiresInvitation.test(statement) || /\b(?:invitations?|invited|qualif\w*|must be)\b/iu.test(statement))) ||
        isUsageDetail(statement) ||
        statement.search(exclusivePlatform) === 0
      );
    };
    const siblingSubject = parts.map((part, index) => {
      if (betaFeatures[index] === 'SIBLING') return true;
      if (related[index] || isQualifier(part)) return false;
      const sentence = normalizeSentence(part);
      return (afterProduct(sentence, products) ?? sentence).search(subjectVerb) > 0 || stages[index] === 'RELEASED';
    });
    let relatedSubject = true;
    const attached = parts.map((part, index) => {
      if (related[index]) {
        relatedSubject = true;
        return true;
      }
      if (siblingSubject[index]) {
        relatedSubject = false;
        return false;
      }
      if (isQualifier(part)) return relatedSubject;
      return false;
    });
    const isAttached = (i: number) => attached[i];
    const contributesScope = hasResearchAvailabilityScope;
    const excerptScope = (start: number, stop: number, event: number, chronology?: EventChronology) =>
      scopeParts
        .slice(start, stop)
        .filter((part, offset) => {
          const position = start + offset;
          if (position === event) return true;
          if (stages[event] === 'LIMITED_BETA' && stages[position] === 'PLANNED') return false;
          if (chronology && !conditionAppliesToRelease(part, chronology)) return false;
          return isAttached(position) && (!releaseProofs[event] || !formerAccess(part));
        })
        .join(' ');
    const betaEnd = (index: number, stop: number) => {
      let end = index + 1;
      for (let i = index + 1; i < stop; i++) {
        if (siblingSubject[i]) break;
        if (isAttached(i)) end = i + 1;
      }
      return end;
    };
    const nextRelease = (start: number) => {
      const stop = parts.findIndex(
        (part, position) =>
          position > start &&
          stages[position] === 'RELEASED' &&
          (related[position] || !!findFeatureRelease(part, featureName, productNames))
      );
      return stop < 0 ? parts.length : stop;
    };
    const betaDetailsStart = (index: number) => {
      let start = index;
      for (let i = index - 1; i >= 0; i--) {
        const preceding = parts[i]!;
        if (siblingSubject[i] || stages[i] === 'RELEASED' || (stages[i] === 'LIMITED_BETA' && !related[i])) break;
        if (isAttached(i) && (limitsRollout(preceding, productNames) || usageLimit.test(preceding))) {
          start = i;
        }
      }
      return start;
    };
    const citedTitle = targetSource && passage === source.title;
    const contextHolds = parts.flatMap<ClassifiedExcerpt>((sentence, index) => {
      const stage = stages[index];
      if (!stage || stage === 'RELEASED' || betaFeatures[index] === 'SIBLING' || formerAccess(sentence)) return [];
      if (stage === 'REVIEW_REQUIRED' && isFutureResearchDate(sentence)) return [];
      const describesRoleScope =
        isRoleDenialInReleaseScope(sentence) ||
        (stage === 'REVIEW_REQUIRED' &&
          readRequiredRoles(sentence).length > 0 &&
          !limitsRollout(sentence, productNames, true));
      if (
        containsQuote &&
        isAttached(index) &&
        describesRoleScope &&
        releaseProofs.slice(0, index).some((proof, prior) => proof && attached.slice(prior + 1, index).every(Boolean))
      )
        return [];
      const isNamed =
        namesFeature(sentence, !citedTitle && !containsQuote) || (containsQuote && betaFeatures[index] === 'TARGET');
      const unnamedPublisherHold = !isNamed && titleNamesFeature && namesFeature(sentence);
      const continuesTrackedFeature =
        containsQuote &&
        index > 0 &&
        isAttached(index) &&
        related[index - 1] &&
        (stage !== 'REVIEW_REQUIRED' || stages[index - 1] === 'RELEASED');
      if (!isNamed && !continuesTrackedFeature && !unnamedPublisherHold) return [];
      const start = stage === 'LIMITED_BETA' ? betaDetailsStart(index) : index;
      const end = stage === 'LIMITED_BETA' ? betaEnd(index, nextRelease(index)) : index + 1;
      return [
        {
          excerpt: quote(start, end),
          eventExcerpt:
            stage === 'LIMITED_BETA' && passage === source.title
              ? (betaDatedInBody ?? scopeParts[index]!)
              : scopeParts[index]!,
          scopeExcerpt: excerptScope(start, end, index),
          stage: unnamedPublisherHold ? 'REVIEW_REQUIRED' : stage,
          separatePassage: true,
          targetEvidence:
            namesFeature(sentence, true) ||
            (containsQuote && anchor.productScope === 'TARGET') ||
            (stage === 'LIMITED_BETA' && passage === source.title && !!betaDatedInBody),
        },
      ];
    });
    if (titledBeta && passage === source.title && contextHolds.length === 0) {
      contextHolds.push({
        excerpt: text,
        eventExcerpt: betaDatedInBody ?? betaInMixedAvailability(text, featureName) ?? text,
        stage: titledTarget ? 'LIMITED_BETA' : 'REVIEW_REQUIRED',
        separatePassage: true,
        targetEvidence: titledTarget,
      });
    }
    if (titledBeta && passage !== source.title && (!betaDatedInBody || !text.includes(betaDatedInBody))) {
      const describesScope = (part: string) =>
        limitsRollout(part, productNames) || eligibility.test(part) || usageLimit.test(part);
      const namedStatement = parts.findIndex((part, i) => namesFeature(part, true) && stages[i] === undefined);
      const firstStatement =
        namedStatement >= 0 ? namedStatement : parts.findIndex((part, i) => isAttached(i) && describesScope(part));
      if (firstStatement >= 0) {
        const end = betaEnd(firstStatement, nextRelease(firstStatement));
        const scope = excerptScope(firstStatement, end, firstStatement);
        if (describesScope(scope)) {
          contextHolds.push({
            excerpt: quote(firstStatement, end),
            eventExcerpt: betaDatedInBody ?? normalizeReviewedResearchText(source.title),
            scopeExcerpt: scope,
            stage: titledTarget ? 'LIMITED_BETA' : 'REVIEW_REQUIRED',
            separatePassage: true,
            targetEvidence: titledTarget,
          });
        }
      }
    }
    const statementsOfScope =
      passage === source.snippet || source.extraSnippets.includes(passage)
        ? parts.flatMap<ClassifiedExcerpt>((sentence, index) => {
            const subject = afterProduct(normalizeSentence(sentence), products);
            const predicate = subject && featurePredicate(subject, displayedFeature);
            const scoped =
              predicate &&
              (scopedAvailabilityPredicate.test(predicate) || readRequiredRoles(predicate).length > 0) &&
              hasResearchAvailabilityScope(sentence);
            const capped =
              predicate &&
              /^(?:(?:is|are) (?:capped|limited)|supports?)\b/u.test(predicate) &&
              usageLimit.test(sentence);
            if ((!stages[index] || stages[index] === 'RELEASED') && (scoped || capped)) {
              return [
                {
                  excerpt: sentence,
                  eventExcerpt: sentence,
                  stage: undefined,
                  separatePassage: true,
                  targetEvidence: true,
                  ...(scoped ? { standaloneScope: true } : {}),
                  ...(capped ? { standaloneLimit: true } : {}),
                },
              ];
            }
            return [];
          })
        : [];
    if (!containsQuote) return [...contextHolds, ...statementsOfScope];
    const firstCitedIndex = segments.findIndex(
      segment => segment.index <= firstQuote && segment.index + segment.segment.length > firstQuote
    );
    const citedStage = stages[firstCitedIndex] ?? anchor.availabilityHold;
    const citesFeatureContext = citedStage !== 'RELEASED' && (related[firstCitedIndex] || !!citedStage);
    const exactContexts = segments.flatMap<ClassifiedExcerpt>((segment, index) => {
      const quoteStart = text.indexOf(anchor.excerpt, segment.index);
      const startsWithCitation = quoteStart >= 0 && quoteStart < segment.index + segment.segment.length;
      const followsInterveningHold =
        citedStage === 'RELEASED' &&
        related[firstCitedIndex] &&
        stages
          .slice(firstCitedIndex + 1, index)
          .some(
            (phase, offset) =>
              (phase === 'LIMITED_BETA' || phase === 'PLANNED') && related[firstCitedIndex + 1 + offset]
          );
      const verifiedReleaseInCitedPassage =
        targetSource &&
        unambiguousCitation &&
        !!releaseProofs[index] &&
        (citesFeatureContext || followsInterveningHold);
      if (!startsWithCitation && !verifiedReleaseInCitedPassage) return [];
      const sentence = parts[index]!;
      const detected =
        stages[index] === 'RELEASED' && !unambiguousCitation && !directReleaseProof ? 'REVIEW_REQUIRED' : stages[index];
      const stage =
        detected === 'PLANNED' || detected === 'LIMITED_BETA' || !startsWithCitation
          ? detected
          : (holdForUnverifiedStage(anchor.availabilityHold) ?? detected);
      const stop = nextRelease(index);

      if (stage === 'LIMITED_BETA') {
        const start = betaDetailsStart(index);
        const end = betaEnd(index, stop);
        return [
          {
            excerpt: quote(start, end),
            eventExcerpt: passage === source.title ? (betaDatedInBody ?? scopeParts[index]!) : scopeParts[index]!,
            scopeExcerpt: excerptScope(start, end, index),
            stage,
            targetEvidence: passage === source.title && !!betaDatedInBody,
          },
        ];
      }

      const proof =
        stage === 'RELEASED' ? (unambiguousCitation ? releaseProofs[index] : directReleaseProof) : undefined;
      const publisherRelease = !!proof && publisherSubjects[index];
      const titleReleaseDate =
        proof && titledRelease && datedTitle && titleCorroboratesRelease(titledRelease, proof) ? datedTitle : undefined;
      const releaseChronology = proof ? { eventExcerpt: proof, titleReleaseDate } : undefined;
      let releaseStart = index;
      let releaseEnd = index + 1;
      if (releaseChronology) {
        for (let i = index - 1; i >= 0; i--) {
          const condition = parts[i]!;
          if (
            stages[i] ||
            !isAttached(i) ||
            !namesFeature(condition, true) ||
            !contributesScope(condition) ||
            !conditionAppliesToRelease(condition, releaseChronology)
          )
            break;
          releaseStart = i;
        }
        for (let i = index + 1; i < stop; i++) {
          const condition = parts[i]!;
          if (
            isAttached(i) &&
            (contributesScope(condition) || usageLimit.test(condition) || hasResearchPriceCondition(condition))
          )
            releaseEnd = i + 1;
        }
      }
      const fullScope = excerptScope(releaseStart, releaseEnd, index, releaseChronology);
      const targetSentence = featureParts[index]!;
      const exception = contrastedRelease(targetSentence, featureName)?.includesException;
      const releaseScope =
        proof && !exception && fullScope.startsWith(targetSentence)
          ? proof + fullScope.slice(targetSentence.length)
          : fullScope;
      for (let i = index - 1; i >= 0; i--) {
        const previous = stages[i];
        const eventExcerpt = scopeParts[i]!;
        if (stage === 'RELEASED' && formerAccess(eventExcerpt)) continue;
        if (proof && previous === 'REVIEW_REQUIRED' && isFutureResearchDate(eventExcerpt)) continue;
        const accessQualifier = previous === 'REVIEW_REQUIRED' && isAttached(i) && isQualifier(eventExcerpt);
        if (!previous || (!related[i] && !accessQualifier)) continue;
        if (previous === 'RELEASED') break;
        if (
          proof &&
          currentRelease(
            {
              stage: 'RELEASED',
              anchor: { ...anchor, excerpt: sentence },
              eventExcerpt: proof,
              scopeExcerpt: releaseScope,
              titleReleaseDate,
            },
            {
              stage: previous,
              anchor: {
                ...anchor,
                productScope: publisherRelease && namesFeature(eventExcerpt, true) ? 'TARGET' : anchor.productScope,
                excerpt: eventExcerpt,
              },
              eventExcerpt,
              scopeExcerpt: excerptScope(betaDetailsStart(i), index, i),
            },
            getPublisherSource
          )
        )
          continue;
        const start = previous === 'LIMITED_BETA' ? betaDetailsStart(i) : i;
        const end = previous === 'LIMITED_BETA' ? betaEnd(index, stop) : index + 1;
        return [
          {
            excerpt: quote(start, end),
            eventExcerpt,
            scopeExcerpt: excerptScope(start, end, i),
            stage: previous,
            targetEvidence: anchor.scopeOnly && namesFeature(eventExcerpt, true),
          },
        ];
      }

      let restrictedAt: number | undefined;
      for (let i = index + 1; i < stop; i++) {
        const part = parts[i]!;
        if (releaseChronology && !conditionAppliesToRelease(part, releaseChronology)) continue;
        if (stage === 'RELEASED' && formerAccess(part)) continue;
        const attached = isAttached(i);
        const qualifier = stages[i];
        if (
          (qualifier === 'LIMITED_BETA' || qualifier === 'PLANNED') &&
          attached &&
          !(stage === 'RELEASED' && historicalBeta.test(part))
        ) {
          const end = qualifier === 'LIMITED_BETA' ? betaEnd(i, stop) : i + 1;
          return [
            {
              excerpt: quote(index, end),
              eventExcerpt: scopeParts[i]!,
              scopeExcerpt: excerptScope(index, end, i),
              stage: qualifier,
            },
          ];
        }
        const uncertainScope =
          !contributesScope(part) &&
          (deniesOutsideRegion.test(part) ||
            /^only [^.!?]{1,100}\b(?:can|may)\s+\p{L}/iu.test(part.replace(availabilityLead, '')) ||
            (/\b(?:only|exclusively|exclusive to|limited to|restricted to)\b/iu.test(part) &&
              /\b(?:available|offered|access|supports?|eligible|rollout|release|feature)\b/iu.test(part)) ||
            /(?:에서만|전용)[^.!?]{0,30}(?:제공|지원)/u.test(part));
        if (
          attached &&
          (limitsRollout(part, productNames, !!proof) ||
            uncertainScope ||
            (eligibility.test(part) && betaAudience.test(part)))
        ) {
          restrictedAt = i;
        }
      }
      if (restrictedAt !== undefined) {
        const end = Math.max(releaseEnd, restrictedAt + 1);
        return [
          {
            excerpt: quote(index, end),
            eventExcerpt: parts[restrictedAt]!,
            scopeExcerpt: excerptScope(index, end, restrictedAt),
            stage: stage === 'PLANNED' ? stage : 'REVIEW_REQUIRED',
          },
        ];
      }
      return [
        {
          excerpt: quote(releaseStart, releaseEnd),
          eventExcerpt: sentence,
          releaseProof: proof,
          targetEvidence: publisherRelease,
          scopeExcerpt: releaseScope,
          titleReleaseDate: proof ? titleReleaseDate : undefined,
          stage,
        },
      ];
    });
    const contexts = [...exactContexts, ...contextHolds];
    return [
      ...contexts,
      ...statementsOfScope.filter(statement => !contexts.some(context => context.excerpt.includes(statement.excerpt))),
    ];
  });
}

export function determineResearchFeatureAvailability(
  featureName: string,
  productNames: readonly string[],
  anchors: ResearchAvailabilityAnchor[],
  sources: Map<string, NormalizedResearchSource>,
  isRequestedPublisher: (sourceUrl: string) => boolean,
  isSiblingSource: (sourceUrl: string) => boolean
): AvailabilityDecision | undefined {
  const getPublisherSource = (sourceId: string) => {
    const source = sources.get(sourceId);
    // Related hosts can contain independently published tenant content.
    return source && isRequestedPublisher(source.url) ? source : undefined;
  };
  const held: AvailabilityDecision[] = [];
  const scheduledConditions: AvailabilityDecision[] = [];
  const retainHold = (event: AvailabilityDecision) => {
    if (event.stage === 'REVIEW_REQUIRED' && isFutureResearchDate(event.eventExcerpt)) scheduledConditions.push(event);
    else held.push(event);
  };
  const releases: AvailabilityDecision[] = [];
  const unattributedLaunches: AvailabilityDecision[] = [];
  const separateScopes = new Map<string, Set<string>>();
  const separateLimits = new Map<string, Set<string>>();
  const unrelatedCitationAnchors: ResearchAnchor[] = [];
  const formerAccessAnchors: ResearchAnchor[] = [];
  const inspectedSources = new Set<string>();
  const products = productNames.map(normalizeResearchFeatureName);
  const feature = normalizeResearchFeatureName(featureName);
  const recordConditions = (source: NormalizedResearchSource, contexts: ClassifiedExcerpt[]) => {
    for (const context of contexts) {
      const conditions = context.standaloneScope
        ? separateScopes
        : context.standaloneLimit
          ? separateLimits
          : undefined;
      if (!conditions) continue;
      const excerpts = conditions.get(source.id) ?? new Set<string>();
      excerpts.add(context.excerpt);
      conditions.set(source.id, excerpts);
    }
  };
  let unrelatedRelease: AvailabilityDecision | undefined;
  let hasCapabilityEvidence = false;
  for (const anchor of anchors) {
    const source = sources.get(anchor.sourceId);
    if (!source) continue;
    const citedSubject = citedFeatureSubject(anchor, products);
    const { sourceId, productScope, excerpt } = anchor;
    const citedStage = classifyResearchFeatureAvailability(excerpt, featureName, productNames);
    const siblingSource = isSiblingSource(source.url);
    const citedFormerAccess = researchAvailabilityStatements(excerpt).every(formerAccess);
    if (
      siblingSource ||
      citedFormerAccess ||
      (citedSubject &&
        (citedStage === 'PLANNED' || citedStage === 'LIMITED_BETA') &&
        featurePredicate(citedSubject, feature) === undefined &&
        !` ${normalizeResearchFeatureName(excerpt)} `.includes(` ${feature} `))
    ) {
      if (citedFormerAccess && !siblingSource) formerAccessAnchors.push({ sourceId, productScope, excerpt });
      else unrelatedCitationAnchors.push(anchor);
      if (citedFormerAccess || citedStage || anchor.availabilityHold) {
        unrelatedRelease ??= {
          stage: 'REVIEW_REQUIRED',
          anchor: { sourceId, productScope, excerpt },
          citedAnchor: anchor,
          eventExcerpt: excerpt,
        };
      }
      continue;
    }
    const sourceEvidence = sourceContexts(anchor, source, featureName, productNames, getPublisherSource);
    inspectedSources.add(sourceId);
    if (!anchor.holdOnly) recordConditions(source, sourceEvidence);
    const heldComparisonDetails = anchor.holdOnly
      ? sourceEvidence
          .filter(context => context.targetEvidence && (context.standaloneScope || context.standaloneLimit))
          .map(context => ({ sourceId, productScope, excerpt: context.excerpt }))
      : [];
    const contexts = sourceEvidence.filter(context => !context.separatePassage);
    const states: ClassifiedExcerpt[] =
      contexts.length > 0
        ? contexts
        : [
            {
              excerpt: anchor.excerpt,
              eventExcerpt: anchor.excerpt,
              stage: citedStage ?? holdForUnverifiedStage(anchor.availabilityHold),
            },
          ];
    if (!anchor.holdOnly && states.some(state => state.stage === undefined)) {
      if (citedSubject && featurePredicate(citedSubject, feature) === undefined) unrelatedCitationAnchors.push(anchor);
      else hasCapabilityEvidence = true;
    }
    for (const { stage, excerpt, eventExcerpt, scopeExcerpt, targetEvidence } of [
      ...states,
      ...sourceEvidence.filter(context => context.separatePassage),
    ]) {
      if (stage && stage !== 'RELEASED') {
        const scope = targetEvidence ? 'TARGET' : productScope;
        retainHold({
          stage: scope === 'UNCONFIRMED' && source.relationToInput === 'EXTERNAL' ? 'REVIEW_REQUIRED' : stage,
          anchor: { sourceId, productScope: scope, excerpt },
          citedAnchor: anchor,
          eventExcerpt,
          scopeExcerpt,
          ...(stage === 'LIMITED_BETA' && heldComparisonDetails.length > 0
            ? { contextAnchors: heldComparisonDetails }
            : {}),
        });
      }
    }
    const releaseContexts = states.filter(({ stage }) => stage === 'RELEASED');
    if (releaseContexts.length === 0 || anchor.holdOnly) continue;
    if (productScope !== 'TARGET' && !releaseContexts.every(context => context.targetEvidence)) {
      const review = {
        stage: 'REVIEW_REQUIRED' as const,
        anchor: { sourceId, productScope, excerpt: releaseContexts[0]!.excerpt },
        citedAnchor: anchor,
        eventExcerpt: releaseContexts[0]!.eventExcerpt,
      };
      if (productScope === 'UNCONFIRMED' && findFeatureRelease(review.eventExcerpt, featureName, productNames))
        unattributedLaunches.push(review);
      else unrelatedRelease ??= review;
    } else {
      const proofs = releaseContexts.flatMap(context => {
        const proof =
          context.releaseProof ?? findFeatureRelease(context.eventExcerpt, featureName, productNames)?.trim();
        return proof ? [{ context, proof }] : [];
      });
      if (proofs.length === releaseContexts.length) {
        for (const { context, proof } of proofs) {
          releases.push({
            stage: 'RELEASED',
            anchor: { sourceId, productScope: 'TARGET', excerpt: context.excerpt },
            citedAnchor: anchor,
            eventExcerpt: proof,
            scopeExcerpt: context.scopeExcerpt,
            titleReleaseDate: context.titleReleaseDate,
          });
        }
      } else {
        const unresolved = {
          stage: 'REVIEW_REQUIRED' as const,
          anchor: { sourceId, productScope, excerpt: releaseContexts[0]!.excerpt },
          citedAnchor: anchor,
          eventExcerpt: releaseContexts[0]!.eventExcerpt,
        };
        if (
          (' ' + normalizeResearchFeatureName(anchor.excerpt) + ' ').includes(
            ' ' + normalizeResearchFeatureName(featureName) + ' '
          )
        ) {
          retainHold(unresolved);
        } else {
          unrelatedRelease ??= unresolved;
        }
      }
    }
  }
  const officialReleaseDates = releases
    .filter(release => getPublisherSource(release.anchor.sourceId) !== undefined)
    .flatMap(release => {
      const date = effectiveEventDate(release);
      return date ? [date[1]] : [];
    });
  for (const source of sources.values()) {
    const official = getPublisherSource(source.id) !== undefined;
    if (inspectedSources.has(source.id) || isSiblingSource(source.url) || (!official && !officialReleaseDates.length))
      continue;
    const sourceAnchor = { sourceId: source.id, excerpt: '', productScope: 'TARGET' as const };
    const contexts = sourceContexts(sourceAnchor, source, featureName, productNames, getPublisherSource);
    if (official) recordConditions(source, contexts);
    for (const { stage, excerpt, eventExcerpt, scopeExcerpt, targetEvidence } of contexts) {
      if (stage && stage !== 'RELEASED') {
        if (!official) {
          const date = targetEvidence ? datedEvent(eventExcerpt) : undefined;
          if (!date || !officialReleaseDates.some(earlier => date[0] > earlier)) continue;
        }
        const anchor: ResearchAnchor = {
          ...sourceAnchor,
          excerpt,
          productScope: targetEvidence ? 'TARGET' : 'UNCONFIRMED',
        };
        retainHold({ stage, anchor, citedAnchor: anchor, eventExcerpt, scopeExcerpt });
      }
    }
  }
  for (const event of held) {
    if (event.stage !== 'LIMITED_BETA' || event.anchor.productScope !== 'TARGET') continue;
    const quote = event.scopeExcerpt ?? event.eventExcerpt;
    const extraScope = [
      ...(separateScopes.get(event.anchor.sourceId) ?? []),
      ...(event.contextAnchors ?? []).map(anchor => anchor.excerpt).filter(hasResearchAvailabilityScope),
    ];
    if (extraScope.length > 0) event.scopeExcerpt = [...new Set([quote, ...extraScope])].join(' ');
  }
  const earlierReleases = (date: readonly [number, number] | undefined) =>
    date
      ? releases.filter(candidate => {
          const candidateDate = effectiveEventDate(candidate);
          return candidateDate && date[0] > candidateDate[1];
        })
      : [];
  const titleScopeOf = (release: AvailabilityDecision): ResearchAnchor | undefined => {
    const title = sources.get(release.anchor.sourceId)?.title;
    if (!title || !conditionAppliesToRelease(title, release)) return;
    const normalized = normalizeResearchFeatureName(title);
    const feature = normalizeResearchFeatureName(featureName);
    const condition =
      featurePredicate(normalized, feature) ??
      featurePredicate(afterProduct(normalized, productNames.map(normalizeResearchFeatureName)) ?? '', feature);
    if (
      condition &&
      (scopedAvailabilityPredicate.test(condition) || readRequiredRoles(condition).length > 0) &&
      hasResearchAvailabilityScope(title)
    ) {
      return { ...release.anchor, excerpt: normalizeReviewedResearchText(title) };
    }
  };
  const releaseScopesOf = (release: AvailabilityDecision): ResearchAnchor[] => {
    const titleScope = titleScopeOf(release);
    const sourceId = release.anchor.sourceId;
    const currentLimits = [...(separateLimits.get(sourceId) ?? [])].filter(
      excerpt => !held.some(candidate => candidate.anchor.sourceId === sourceId) || !!datedEvent(excerpt)
    );
    const snippets = [...(separateScopes.get(sourceId) ?? []), ...currentLimits].flatMap(excerpt => {
      if (!conditionAppliesToRelease(excerpt, release)) return [];
      return [{ ...release.anchor, excerpt }];
    });
    return titleScope ? [titleScope, ...snippets] : snippets;
  };
  const conflictingReleases: AvailabilityDecision[] = [];
  const releaseSourceIds = new Set(releases.map(event => event.anchor.sourceId));
  // Repeated event text does not make a non-publisher's scope authoritative.
  const releaseGroupKey = (event: AvailabilityEvent) =>
    JSON.stringify([!!getPublisherSource(event.anchor.sourceId), event.eventExcerpt, effectiveEventDate(event)]);
  const releaseGroups = new Map<
    string,
    {
      eventExcerpt: string;
      date: ReturnType<typeof datedEvent>;
      citations: AvailabilityDecision[];
      scopeExcerpts: Set<string>;
      standaloneScopes: Set<string>;
      supportingScopes: Set<string>;
      conditions: ResearchAnchor[];
    }
  >();
  const releaseGroupFor = (event: AvailabilityEvent) => releaseGroups.get(releaseGroupKey(event))!;
  const featureFacts = (excerpt: string) => researchFactsForFeature(excerpt, featureName, productNames);
  const isScopeCitation = (scope: ResearchAvailabilityAnchor) => {
    if (scope.productScope !== 'TARGET' || scope.holdOnly) return false;
    const facts = featureFacts(scope.excerpt);
    return (
      scope.scopeOnly ||
      (hasResearchAvailabilityScope(facts) && !classifyResearchFeatureAvailability(facts, featureName, productNames))
    );
  };
  const isEarlierCondition = (scope: ResearchAvailabilityAnchor, release: AvailabilityEvent) =>
    researchConditionContextPrecedes(scope.excerpt, sources.get(scope.sourceId), release) &&
    !findFeatureRelease(scope.excerpt, featureName, productNames);
  for (const release of releases) {
    // A separately cited condition may narrow this release. It must never
    // broaden the release beyond scope already stated by the release itself.
    const priorEvidence = [
      ...formerAccessAnchors,
      ...held.map(candidate => candidate.anchor),
      ...earlierReleases(effectiveEventDate(release)).map(earlier => earlier.anchor),
    ];
    const standaloneScopes = anchors.filter(
      scope =>
        isScopeCitation(scope) &&
        (!releaseSourceIds.has(scope.sourceId) || scope.sourceId === release.anchor.sourceId) &&
        conditionAppliesToRelease(scope.excerpt, release) &&
        researchConditionContextApplies(scope.excerpt, sources.get(scope.sourceId), release) &&
        !isEarlierCondition(scope, release) &&
        !priorEvidence.some(earlier => earlier.sourceId === scope.sourceId && earlier.excerpt.includes(scope.excerpt))
    );
    const conditions = releaseScopesOf(release);
    const key = releaseGroupKey(release);
    const group = releaseGroups.get(key) ?? {
      eventExcerpt: release.eventExcerpt,
      date: effectiveEventDate(release),
      citations: [],
      scopeExcerpts: new Set<string>(),
      standaloneScopes: new Set<string>(),
      supportingScopes: new Set<string>(),
      conditions: [],
    };
    group.citations.push(release);
    group.scopeExcerpts.add(featureFacts(release.scopeExcerpt ?? release.eventExcerpt));
    const publisherRelease = !!getPublisherSource(release.anchor.sourceId);
    for (const qualifier of [...standaloneScopes, ...conditions]) {
      const facts = featureFacts(qualifier.excerpt);
      group.standaloneScopes.add(facts);
      if (!publisherRelease || getPublisherSource(qualifier.sourceId)) group.supportingScopes.add(facts);
    }
    group.conditions.push(...conditions);
    releaseGroups.set(key, group);
  }
  const launchReports = [...releaseGroups.values()].map(group => ({
    group,
    day: group.date && group.date[0] === group.date[1] ? group.date[0] : undefined,
    event: normalizeResearchFeatureName(
      normalizeDayFirstDate(group.eventExcerpt).replace(generalAvailabilityTransition, 'reached general availability')
    ),
    scope: [...group.scopeExcerpts, ...group.standaloneScopes],
  }));
  const scopedReleases = launchReports.flatMap(({ group, day, event, scope }) => {
    const releaseScope = [...group.scopeExcerpts].join(' ');
    const standaloneScopes = [...group.standaloneScopes];
    const conflictingReport = launchReports.some(other => {
      if (other.group === group) return false;
      const sameDay = day !== undefined && other.day === day;
      const otherDate = other.group.date;
      const datesCompatible =
        !group.date || !otherDate || (group.date[0] <= otherDate[1] && otherDate[0] <= group.date[1]);
      return (sameDay || (other.event === event && datesCompatible)) && hasContradictoryScope(scope, other.scope);
    });
    if (
      hasContradictoryScope(scope) ||
      conflictingReport ||
      standaloneScopes.some(scope => conflictsWithReleaseScope(releaseScope, scope))
    ) {
      for (const release of group.citations) conflictingReleases.push({ ...release, stage: 'REVIEW_REQUIRED' });
      return [];
    }
    const roleEvidence = [releaseScope, ...standaloneScopes].join(' ');
    const supportingRoleEvidence = [releaseScope, ...group.supportingScopes].join(' ');
    return group.citations.map(release => ({
      release,
      releaseScope,
      standaloneScopes,
      roleEvidence,
      supportingRoleEvidence,
    }));
  });
  const coversHeldScope = (candidate: (typeof scopedReleases)[number], earlier: AvailabilityDecision) =>
    coversEarlierAvailabilityScope(
      candidate.release,
      earlier,
      candidate.releaseScope,
      candidate.supportingRoleEvidence
    ) &&
    candidate.standaloneScopes.every(scope =>
      coversEarlierAvailabilityScope(candidate.release, earlier, scope, candidate.roleEvidence)
    );
  const datedBetas = held.filter(phase => phase.stage === 'LIMITED_BETA' && !!effectiveEventDate(phase));
  const releaseProofKey = (sourceId: string, proof: string) => `${sourceId}\u0000${proof}`;
  const citedReleaseProofs = new Set(releases.map(event => releaseProofKey(event.anchor.sourceId, event.eventExcerpt)));
  // Collected release dates can disambiguate older beta cycles without making a proposal selectable.
  const uncitedEarlierLaunches = datedBetas.length
    ? [...sources.values()].flatMap<AvailabilityEvent>(source => {
        if (!getPublisherSource(source.id) || isSiblingSource(source.url)) return [];
        return [source.title, source.snippet, ...source.extraSnippets].flatMap(passage =>
          researchAvailabilityStatements(passage).flatMap(excerpt => {
            const proof = findFeatureRelease(excerpt, featureName, productNames)?.trim();
            if (!proof || !datedEvent(proof) || citedReleaseProofs.has(releaseProofKey(source.id, proof))) return [];
            return [
              {
                stage: 'RELEASED',
                anchor: { sourceId: source.id, productScope: 'TARGET', excerpt },
                eventExcerpt: proof,
              },
            ];
          })
        );
      })
    : [];
  const betaAfterPriorRelease = new Set(
    datedBetas.filter(
      phase =>
        scopedReleases.some(
          candidate =>
            !!getPublisherSource(candidate.release.anchor.sourceId) &&
            researchEvidencePrecedes(candidate.release, phase) &&
            coversHeldScope(candidate, phase)
        ) ||
        uncitedEarlierLaunches.some(
          earlier =>
            researchEvidencePrecedes(earlier, phase) &&
            coversEarlierAvailabilityScope(earlier, phase, earlier.eventExcerpt)
        )
    )
  );
  const followsHeldPhase = (release: AvailabilityEvent, earlier: AvailabilityDecision) =>
    releaseFollowsHold(release, earlier, getPublisherSource, betaAfterPriorRelease.has(earlier));
  const individuallyResolvedBetas = new Map<AvailabilityDecision, AvailabilityDecision[]>();
  const completedBetaScopes = new Map<AvailabilityDecision, Set<AvailabilityDecision>>();
  for (const earlier of held) {
    if (earlier.stage !== 'LIMITED_BETA') continue;
    const later = scopedReleases.filter(({ release }) => followsHeldPhase(release, earlier));
    individuallyResolvedBetas.set(
      earlier,
      later.filter(candidate => coversHeldScope(candidate, earlier)).map(candidate => candidate.release)
    );
    // Separate launches can cover the beta together when none introduces a conflicting scope.
    if (
      later.length < 2 ||
      later.some(
        ({ releaseScope, standaloneScopes }) =>
          readExclusiveScope(releaseScope).some(Boolean) ||
          readExcludedScope(releaseScope).some(values => values.length > 0) ||
          standaloneScopes.some(scope => hasResearchAvailabilityScope(scope) && !releaseScope.includes(scope))
      )
    )
      continue;
    const combinedScope = later.map(candidate => candidate.releaseScope);
    if (
      scopeAllowsRelease(
        combinedScope,
        earlier.scopeExcerpt ?? earlier.eventExcerpt,
        false,
        later.map(candidate => candidate.supportingRoleEvidence)
      )
    ) {
      completedBetaScopes.set(earlier, new Set(later.map(candidate => candidate.release)));
    }
  }
  const qualifyingReleases = scopedReleases
    .filter(launch => {
      const { release } = launch;
      if (!getPublisherSource(release.anchor.sourceId)) return false;
      return held.every(
        candidate =>
          (candidate.anchor.productScope !== 'TARGET' &&
            !getPublisherSource(candidate.anchor.sourceId) &&
            sources.get(candidate.anchor.sourceId)?.relationToInput === 'EXTERNAL' &&
            !productNames.some(product =>
              (' ' + normalizeResearchFeatureName(candidate.anchor.excerpt) + ' ').includes(
                ' ' + normalizeResearchFeatureName(product) + ' '
              )
            )) ||
          completedBetaScopes.get(candidate)?.has(release) ||
          (followsHeldPhase(release, candidate) &&
            individuallyResolvedBetas.get(candidate)?.some(event => researchEvidencePrecedes(event, release))) ||
          (followsHeldPhase(release, candidate) && coversHeldScope(launch, candidate))
      );
    })
    .map(candidate => candidate.release);
  const unconfirmedReports = releases.filter(event => !qualifyingReleases.includes(event));
  const released = latestAvailability(qualifyingReleases);
  const earlierAnchors = (currentConditions: ResearchAnchor[] = []) => [
    ...formerAccessAnchors,
    ...held.flatMap(event => [
      event.anchor,
      ...(event.contextAnchors ?? []),
      ...(event.stage === 'LIMITED_BETA' && event.anchor.productScope === 'TARGET'
        ? [...(separateScopes.get(event.anchor.sourceId) ?? []), ...(separateLimits.get(event.anchor.sourceId) ?? [])]
            .filter(
              excerpt =>
                !currentConditions.some(
                  condition => condition.sourceId === event.anchor.sourceId && condition.excerpt === excerpt
                )
            )
            .map(excerpt => ({ ...event.anchor, excerpt }))
        : []),
    ]),
  ];
  if (released) {
    const releaseScope = (event: AvailabilityDecision) => {
      const group = releaseGroupFor(event);
      return [...group.scopeExcerpts, ...group.standaloneScopes].join(' ');
    };
    const currentScope = releaseScope(released);
    const supersededReleases = earlierReleases(effectiveEventDate(released)).filter(earlier => {
      const earlierScope = releaseScope(earlier);
      if (scopeAllowsRelease([currentScope], earlierScope)) return true;
      const priorScope = readScope(earlierScope);
      const excludesPriorScope = (excerpt: string) => {
        const denied = readExcludedScope(excerpt);
        const allowed = readScope(excerpt);
        return readExclusiveScope(excerpt).some(
          (exclusive, index) =>
            scopeValuesOverlap(denied[index]!, priorScope[index]!, index) ||
            (exclusive && [...priorScope[index]!].some(name => !coversScopeValue(allowed[index]!, name, index)))
        );
      };
      const priorDate = effectiveEventDate(earlier)!;
      return (
        excludesPriorScope(currentScope) ||
        held.some(
          event =>
            event.anchor.productScope === 'TARGET' &&
            (effectiveEventDate(event)?.[0] ?? 0) > priorDate[1] &&
            excludesPriorScope(event.scopeExcerpt ?? event.eventExcerpt)
        )
      );
    });
    const currentReleases = qualifyingReleases
      .filter(candidate => !supersededReleases.includes(candidate))
      .map(candidate => {
        const group = releaseGroupFor(candidate);
        return {
          stage: candidate.stage,
          anchor: candidate.anchor,
          eventExcerpt: candidate.eventExcerpt,
          titleReleaseDate: candidate.titleReleaseDate,
          scopeExcerpt: [...group.scopeExcerpts].join(' '),
          conditions: group.conditions,
        };
      });
    const currentConditions = currentReleases.flatMap(event => event.conditions);
    const earlierScopeCitations = anchors.filter(scope => {
      if (!isScopeCitation(scope)) return false;
      const context = researchConditionContext(scope.excerpt, sources.get(scope.sourceId)) ?? scope.excerpt;
      const applicable = researchReleasesForCondition(currentReleases, context, scope.sourceId);
      return (
        applicable.every(event => isEarlierCondition(scope, event)) &&
        !currentConditions.some(
          condition => condition.sourceId === scope.sourceId && condition.excerpt === scope.excerpt
        )
      );
    });
    const rejected = conflictingReleases.flatMap(event => [
      event.anchor,
      event.citedAnchor,
      ...releaseGroupFor(event).conditions,
    ]);
    const unconfirmed = unconfirmedReports.flatMap(event => [
      event.anchor,
      event.citedAnchor,
      ...releaseGroupFor(event).conditions,
    ]);
    return {
      ...released,
      scopeExcerpt: [...releaseGroupFor(released).scopeExcerpts].join(' '),
      contextAnchors: [
        ...earlierAnchors(currentConditions),
        ...earlierScopeCitations,
        ...unconfirmed,
        ...unattributedLaunches.flatMap(event => [event.anchor, event.citedAnchor]),
      ],
      pastReleases: supersededReleases.map(earlier => earlier.anchor),
      currentReleases,
      releaseScopes: currentConditions,
      unrelatedCitationAnchors: [...unrelatedCitationAnchors, ...rejected],
    };
  }
  const limitedBeta = latestAvailability(held.filter(candidate => candidate.stage === 'LIMITED_BETA'));
  const pendingAvailability =
    limitedBeta ??
    latestAvailability(
      held.filter(candidate => candidate.stage === 'PLANNED' && candidate.anchor.productScope === 'TARGET')
    );
  const laterWithdrawal =
    pendingAvailability &&
    latestAvailability(
      held.filter(
        candidate =>
          candidate.stage === 'REVIEW_REQUIRED' &&
          candidate.anchor.productScope === 'TARGET' &&
          withdrawnAvailability.test(candidate.eventExcerpt) &&
          researchEvidencePrecedes(pendingAvailability, candidate)
      )
    );
  const selected =
    laterWithdrawal ?? limitedBeta ?? latestAvailability(held.filter(candidate => candidate.stage === held[0]?.stage));
  if (selected)
    return {
      ...selected,
      contextAnchors: [
        ...earlierAnchors(),
        ...releases.map(candidate => candidate.anchor),
        ...[...releaseGroups.values()].flatMap(group => group.conditions),
      ],
    };
  const conflict = latestAvailability(conflictingReleases);
  if (conflict) {
    const group = releaseGroupFor(conflict);
    return { ...conflict, contextAnchors: [...group.citations.map(citation => citation.anchor), ...group.conditions] };
  }
  const unconfirmed = latestAvailability([...unconfirmedReports, ...unattributedLaunches]);
  if (unconfirmed) return { ...unconfirmed, stage: 'REVIEW_REQUIRED' };
  const scheduled = latestAvailability(scheduledConditions);
  if (scheduled) return scheduled;
  return hasCapabilityEvidence ? undefined : unrelatedRelease;
}
