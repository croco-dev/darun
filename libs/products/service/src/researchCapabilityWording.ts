// 기능이 다루는 대상을 꾸미는 말이 출시 예고나 이용 제한의 표현과 겹치는 경우를 읽는다.
// 여기서 알아보지 못한 문장은 등록 전에 확인하도록 보류된 채로 둔다.

const koreanContent = String.raw`(?:페이지|보드|문서|파일|폴더|채널|프로젝트|공간|스페이스|링크|회의|회의실|방|대화방|대화|메시지|게시물|게시글|글|캘린더|일정|앨범|사진|노트|메모|영상|동영상|콘텐츠|자료|데이터|정보|목록|스토리|방송)`;
const koreanObject = String.raw`${koreanContent}(?:을|를|이|가|은|는|에|로|으로|와|과|도)(?!\p{L})`;
const offering = '기능|서비스|제품|버전|옵션|요금제|플랜|앱|단계|상태';
const copula = '(?:입니다|이에요|예요|이며|이고|이다|이라|인데)';
const trackedItem = String.raw`(?:${koreanContent}|작업|할\s*일|업무|이슈|티켓|과제|요청|문의|주문|결제|청구서|알림|이메일|메일|댓글|기사|뉴스|책|강의|고객)`;
const itemProgress =
  '(?:읽|열어\\s*보|확인하|답하|답장하|회신하|(?:끝내|끝나|마치|보내)|(?:완료|처리|해결|배정|할당|지정|분류|정리|제출|결제|납부|발송|저장)(?:하|되))';
const itemProperty = '(?:담당자|마감일|기한|답장|답변|제목|라벨|태그|분류|카테고리|댓글|설명|우선순위)';
const pendingItem = new RegExp(
  String.raw`(?<!\p{L})아직\s+(?:${itemProgress}지\s*(?:않은|않는)|${itemProperty}(?:이|가|도)\s*없는)\s+(?=${trackedItem}(?!${copula}))(?![^.!?]*(?:않|없|(?:${offering})${copula}))`,
  'gu'
);
const recurringRecord =
  '카드값|청구액|청구서|결제액|결제일|납부액|납부일|지출|예산|일정|스케줄|날씨|예보|급여|월급|매출|수입|세금|이자|식단|할\\s*일|회의|약속|재고|수요';
const upcomingRecord = new RegExp(
  String.raw`(?:다음\s*(?:달|주|분기)|내년)의?\s+(?:예상\s+|예정된\s+)?(?:${recurringRecord})(?:을|를|과|와|이|가)\s+(?![^.!?]*(?:${offering})(?:을|를|이|가)(?!\p{L}))(?=(?:\p{L}+\s+){0,2}?(?!추가|새로|개편|통해|위해)\p{L}+(?:해|하여|는|할)\s)`,
  'gu'
);
const preparingAudience =
  /\p{L}+(?:을|를)\s+(?:개발|준비)\s*중인\s+(?=(?:\p{L}+\s+){0,2}?(?:학생|수험생|사람|분|사용자|이용자|고객|회원|팀|기업|회사|사업자|창업자|개발자|직장인|취업준비생|구직자|부부|가족)(?:들)?(?:에게|께|을\s+위|를\s+위))/gu;
const koreanDate = String.raw`(?:20\d{2}년\s*)?\d{1,2}월(?:\s*\d{1,2}일)?`;
const recordPeriod = new RegExp(String.raw`(?:${koreanDate}\s*부터\s*)?${koreanDate}\s*까지의\s+`, 'gu');
const applicationDeadline =
  /(?<!부터\s*)(?<!\d)\d{1,2}월\s*\d{1,2}일\s*까지\s+(?=[^.!?]*(?:신고|신청|접수|납부|제출|예약|응모|정산))/gu;
const launchWording = /출시|도입|오픈|선보|예정|계획|새로|처음|추가/u;
const offeringPeriod = /공개|종료|중단|부터|20\d{2}년/u;

const englishContent = String.raw`(?:files?|folders?|documents?|docs|notes?|photos?|videos?|images?|pages?|messages?|emails?|posts?|tasks?|issues?|projects?|meetings?|events?|reminders?|reports?|calls?|appointments?|payments?|invoices?|comments?|notifications?|bookmarks?|passwords?|data|content)`;
const futureTime =
  /\b(?:soon|tomorrow|later this|next (?:week|month|quarter|year|release|version)|this (?:week|month|quarter|year|spring|summer|fall|autumn|winter)|(?:january|february|march|april|may|june|july|august|september|october|november|december)\b|q[1-4]\b|20\d{2}|starting|coming)/iu;
const productChange =
  /\b(?:launch\w*|releas\w*|ship\w*|roll(?:s|ed|ing)? out|rollout|beta|preview|general(?:ly)? availab\w*|go(?:es)? live|roadmap|development|demand|vot\w*|upvot\w*|request\w*|ask\w*|wait\s?list\w*|sign(?:s|ed)? up)\b/iu;
const productUpdate =
  /\bupcoming\b|\b(?:an?|the|this|our|app|new|next|latest) (?:[\p{L}-]+ ){0,2}?(?:updates?|upgrades?|versions?)\b|\b(?:you|your team) (?:update|upgrade)\b/iu;
const configuredTiming =
  /\b(?:can|could|may) be (?:set|scheduled) (?:to|for)\b(?! (?:launch|release|ship|open|debut|go live|roll out)\b)/giu;
const scheduledItem = new RegExp(String.raw`(\b${englishContent}) scheduled (?:for|to)\b`, 'giu');
const itemState =
  '(?:assigned|read|completed|finished|done|resolved|answered|replied|sent|paid|reviewed|viewed|seen|submitted|processed|sorted|labell?ed|tagged|archived)';
// 「Linear issues are not yet assigned automatically」처럼 문장의 서술이 「not yet」이면 기능의 미지원일 수 있다.
const pendingEnglishItem = new RegExp(
  String.raw`(\b${englishContent}(?: (?:that|which) (?:are|were|have|has)|(?: (?:that|which))? (?:you|they|your \p{L}+) (?:have|has))?) not yet (?=(?:been )?${itemState}\b(?! automatically\b))`,
  'giu'
);
const ownContentAccess = new RegExp(
  String.raw`(^|[.!?]\s+)((?:(?:the |an? )?(?:[\p{L}-]+ )?(?:versions?|cop(?:y|ies)|contents?|history) of )?(?:all (?:of )?)?your (?:[\p{L}-]+ ){0,2}?${englishContent}(?:(?:, | and |, and )${englishContent})*) will (?:(?:also|always|then|automatically) )?be (available|accessible)(?=(?: offline| (?:across|on|from) (?:all|any|every|each|your)(?: of)?(?: your)? (?:[\p{L}-]+ )?(?:devices?|computers?|phones?|tablets?|browsers?))+(?:[.!?]|$))`,
  'giu'
);
const triggerClause = String.raw`(?:when|whenever|if|once|after|as soon as|every time|each time) (?:you|your|an?|someone|anyone|any|each) [^,.!?]{1,80}`;
// 「will add AI summaries」는 새 기능의 예고일 수 있어, 만들거나 여는 대상이 콘텐츠 하나일 때만 자동화로 읽는다.
const automatedAction = String.raw`[^,.!?]{0,60}?\bwill (?:also |then |automatically |instantly )?(?:add|provide|open) (?:an?|the|your|that) (?:(?:new|blank|matching|linked|related) )?(?:${englishContent}|rows?|threads?|records?|entry|entries|cards?|links?)(?=[.!?,]|$| (?:to|for|in|on|with|from|when|whenever|if|once|after|each|every|automatically)\b)[^.!?]*`;
const triggeredActions = [
  new RegExp(String.raw`(?:^|(?<=[.!?]\s+))${triggerClause}, ${automatedAction}`, 'giu'),
  new RegExp(String.raw`(?:^|(?<=[.!?]\s+))${automatedAction} ${triggerClause}(?=[.!?]|$)`, 'giu'),
];

function describesAutomation(action: string): boolean {
  return ![futureTime, productChange, productUpdate].some(pattern => pattern.test(action));
}

/** 제공 시점을 말하지 않는 「아직」「다음 달」「준비 중」「will」 같은 표현을 지운 문장을 돌려준다. */
export function withoutHandledItemTiming(statement: string, featureName?: string): string {
  const label = featureName && statement.startsWith(`${featureName} `) ? `${featureName} ` : '';
  return label + withoutItemTiming(statement.slice(label.length));
}

function withoutItemTiming(statement: string): string {
  const korean = statement.replace(pendingItem, '').replace(preparingAudience, '').replace(recordPeriod, '');
  const text = launchWording.test(korean)
    ? korean
    : korean
        .replace(upcomingRecord, '')
        .replace(applicationDeadline, period => (offeringPeriod.test(korean) ? period : ''));
  const english = triggeredActions.reduce(
    (current, pattern) =>
      current.replace(pattern, action => (describesAutomation(action) ? action.replace(/\bwill\b/iu, 'does') : action)),
    text.replace(configuredTiming, 'can').replace(pendingEnglishItem, '$1 ')
  );
  if (futureTime.test(english) || productChange.test(english)) return english;
  return english.replace(scheduledItem, '$1').replace(ownContentAccess, '$1$2 are $3');
}

const invitedAudience = String.raw`초대받은\s+(?:\p{L}+\s+){0,2}?\p{L}+만(?:이)?`;
const selectedAudience = String.raw`(?:일부|선정된|선택된)\s*(?:사용자|고객|워크스페이스|관리자)(?:들)?(?:에게|에)만`;
const contentAccess = '(?:볼|보거나|열|읽|열람|조회|확인|액세스|접근|접속|들어|입장|편집|수정|공유|공개할)';
const contentPermission = String.raw`(?:공개|공유)(?:할\s*수|하(?:거나|도록))`;
// 권한을 정한 콘텐츠가 아니라 기능을 주거나 쓴다는 말이 이어지면 그 기능의 이용 제한이다.
const offersFeature = String.raw`[^.!?]*(?:(?:${offering})(?:(?:을|를|이|가|은|는|에|도)?(?!\p{L})|${copula})|(?<!${koreanContent})(?:을|를)\s|(?<!${koreanContent})(?:이|가)\s+(?:제공|지원|공개|출시|열)|(?:제공|지원|사용|이용|출시)(?:되|됩|할\s*수))`;
const contentSharing = new RegExp(
  String.raw`(?<!\p{L})(?:${invitedAudience}\s+(?:${koreanObject}\s+${contentAccess}|${contentAccess}\p{L}*(?:\s*수\s*있)?는\s+(?:\p{L}+\s+){0,2}?${koreanObject})|${selectedAudience}\s+${koreanObject}\s+${contentPermission})(?!${offersFeature})`,
  'gu'
);

/** 「초대받은 사람만 볼 수 있는 보드」처럼 공유한 콘텐츠의 권한을 말하는 표현을 지운 문장을 돌려준다. */
export function withoutContentSharing(statement: string): string {
  return statement.replace(contentSharing, '');
}
