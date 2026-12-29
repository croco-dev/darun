// 기능이 다루는 대상을 꾸미는 말이 출시 예고나 이용 제한의 표현과 겹치는 경우를 읽는다.
// 여기서 알아보지 못한 문장은 등록 전에 확인하도록 보류된 채로 둔다.

const koreanContent = String.raw`(?:페이지|보드|문서|파일|폴더|채널|프로젝트|공간|스페이스|링크|회의|회의실|방|대화방|채팅방|대화|메시지|게시물|게시글|글|캘린더|일정|앨범|사진|노트|메모|영상|동영상|콘텐츠|자료|데이터|정보|목록|스토리|방송|댓글|워크스페이스|팀스페이스|그룹|대시보드|화이트보드)`;
const koreanObject = String.raw`${koreanContent}(?:을|를|이|가|은|는|에|에서|로|으로|와|과|도)(?!\p{L})`;
const offering = '기능|서비스|제품|버전|옵션|요금제|플랜|앱|단계|상태';
const copula = '(?:입니다|이에요|예요|이며|이고|이다|이라|인데)';
export const trackedItem = String.raw`(?:${koreanContent}|작업|할\s*일|업무|이슈|티켓|과제|지출|요청|문의|질문|주문|예약|결제|거래|청구서|영수증|쿠폰|포인트|계약서?|서류|신청서|알림|이메일|메일|리뷰|기사|뉴스|책|강의|강좌|문제|단어|계정|구독|고객)`;
const personalAction =
  '(?:읽|보|듣|먹|풀|쓰|받|열어\\s*보|끝내|마치|보내|답하|(?:답장|회신|연락|팔로우|구매|방문|참여|확인|검토|사용|결제|납부|제출|서명|저장|분류|정리|완료|해결|처리)하)';
const itemProcess =
  '(?:끝나|(?:승인|배정|할당|지정|발송)하|(?:확인|검토|승인|완료|처리|해결|배정|할당|지정|분류|정리|제출|서명|결제|납부|발송|저장)되)';
export const itemProgress = `(?:${personalAction}|${itemProcess})`;
const itemProperty = '(?:담당자|마감일|기한|답장|답변|제목|라벨|태그|분류|카테고리|댓글|설명|우선순위)';
// 「메시지를 지원하지 않습니다」처럼 서술이 부정이거나 단계를 말하면 기능 자체의 상태일 수 있다.
const unfinishedOffering = String.raw`[^.!?]*(?:(?:지(?:는|도)?\s*(?:않|못)|수\s*없)(?:습|아요|어요|합니다|해요|는다|다(?!\p{L})|(?:는|하는)\s+(?:\p{L}+\s+){0,2}?(?:${offering}))|(?:단계|상태|버전)${copula}|(?:초기|시범|실험|시험|베타)\s)`;
// 「읽지 않은」은 사람이 하는 일이라 무엇을 꾸며도 항목의 상태지만, 「완료되지 않은」은 기능의 단계일 수 있어 항목 이름을 함께 본다.
const pendingItem = new RegExp(
  String.raw`(?<!\p{L})아직\s+(?:\p{L}+\s+){0,2}?(?:${personalAction}지\s*(?:않은|않는)\s+(?!AI\s|(?:${offering})|\p{L}+${copula})|(?:${itemProcess}지\s*(?:않은|않는)|${itemProperty}(?:이|가|도)\s*없는)\s+(?=(?:(?!AI\s)\p{L}+\s+)?${trackedItem}(?!${copula})))(?!${unfinishedOffering})`,
  'gu'
);
const recurringRecord =
  '카드값|월세|관리비|구독료|사용료|보험료|공과금|요금|대출금|상환액|수업|시험|근무|출장|여행|행사|공연|경기|청구액|청구서|결제액|결제일|납부액|납부일|지출|예산|일정|스케줄|날씨|예보|급여|월급|매출|수입|세금|이자|식단|할\\s*일|회의|약속|재고|수요';
const launchedOffering = String.raw`[^.!?]*(?:${offering})(?:을|를|이|가)\s+(?:\p{L}+\s+)?(?:공개|배포|적용|시작|열리|열립|나오|나옵|제공되|제공됩)`;
// 「다음 주 회의를 요약하는 기능」의 때는 기능이 아니라 회의를 꾸민다.
const upcomingRecord = new RegExp(
  String.raw`(?:다음\s*(?:달|주|분기)|내년)의?\s+(?:예상\s+|예정된\s+)?(?:${recurringRecord})(?:을|를|과|와|이|가)\s+(?!${launchedOffering})(?=(?:\p{L}+\s+){0,2}?(?!추가|새로|개편|통해|위해)\p{L}+(?:해|하여|여|려|는|할)\s)`,
  'gu'
);
const preparingAudience =
  /\p{L}+(?:을|를)\s+(?:개발|준비)\s*중인\s+(?=(?:\p{L}+\s+){0,2}?(?:학생|수험생|사람|분|사용자|이용자|고객|회원|팀|기업|회사|사업자|창업자|개발자|직장인|취업준비생|구직자|부부|가족)(?:들)?(?:에게|께|을\s+위|를\s+위))/gu;
const koreanDate = String.raw`(?:20\d{2}년\s*)?\d{1,2}월(?:\s*\d{1,2}일)?`;
const recordPeriod = new RegExp(String.raw`(?:${koreanDate}\s*부터\s*)?${koreanDate}\s*까지의\s+`, 'gu');
const filing = '(?:신고|신청|접수|납부|제출|예약|응모|정산)';
// 「신청하면」「신청을 받아」 뒤에 주는 기능은 기한이 있는 제공이라 신고·신청 자체가 목적어일 때만 읽는다.
const applicationDeadline = new RegExp(
  String.raw`(?<!부터\s*)(?<!\d)\d{1,2}월\s*\d{1,2}일\s*까지\s+(?=(?:\p{L}+\s+){0,3}?\p{L}*${filing}(?:을|를)\s+(?!받)(?![^.!?]*(?:\p{L}면\s|(?<!${filing}|서비스|기능)(?:을|를)\s)))`,
  'gu'
);
const launchWording = /출시|도입|오픈|선보|예정|계획|새로|처음|추가/u;
const offeringPeriod = /공개|종료|중단|부터|20\d{2}년/u;

const englishContent = String.raw`(?:files?|folders?|documents?|docs|notes?|photos?|videos?|images?|pages?|messages?|emails?|posts?|tasks?|issues?|projects?|meetings?|events?|reminders?|reports?|calls?|appointments?|payments?|invoices?|receipts?|contracts?|tickets?|orders?|articles?|conversations?|comments?|notifications?|bookmarks?|passwords?|data|content)`;
const futureTime =
  /\b(?:soon|tomorrow|later this|next (?:week|month|quarter|year|release|version)|this (?:week|month|quarter|year|spring|summer|fall|autumn|winter)|(?:january|february|march|april|may|june|july|august|september|october|november|december)\b|q[1-4]\b|20\d{2}|starting|coming)/iu;
const productChange =
  /\b(?:launch\w*|releas\w*|ship\w*|roll(?:s|ed|ing)? out|rollout|beta|preview|general(?:ly)? availab\w*|go(?:es)? live|roadmap|development|demand|enough|(?:upvot|vot|request|ask)\w*(?! (?:an?|the|your|access|approval|feedback|for (?:an?|the|access|approval|feedback|review))\b)|wait\s?list\w*|sign(?:s|ed)? up)\b/iu;
const productUpdate = new RegExp(
  [
    String.raw`\bupcoming\b`,
    String.raw`\b(?:with|in|after|once|until|following|from) (?:an?|the|this|our|your|new|next|latest) (?:[\p{L}-]+ ){0,2}?(?:updates?|upgrades?|versions?)\b`,
    String.raw`\bwhen (?:the|this|our|next) (?:[\p{L}-]+ ){0,2}?(?:updates?|upgrades?|versions?)\b`,
    String.raw`\b(?:you|your team) upgrade\b`,
    String.raw`\b(?:you|your team) update(?=[,.!?]|$| to\b| (?:(?:an?|the|this|our|your) )?(?:[\p{L}-]+ )?(?:app|software|version|client|extension|plugin|browser)\b)`,
  ].join('|'),
  'iu'
);
// 「When you update Linear」의 대상은 콘텐츠가 아니라 이름을 가진 제품이다.
const namedProductUpdate = /\b[Yy]ou(?:r team)? update \p{Lu}/u;
const itemDueDate = /\bdue (?:soon|today|tomorrow|(?:this|next) \w+)\b/giu;
const configuredTiming =
  /\b(?:can|could|may) be (?:set|scheduled) (?:to|for)\b(?! (?:launch|release|ship|open|debut|go live|roll out)\b)/giu;
const scheduledItem = new RegExp(String.raw`(\b${englishContent}) scheduled (?:for|to)\b`, 'giu');
const itemState =
  '(?:assigned|approved|signed|published|delivered|read|completed|finished|done|resolved|answered|replied|sent|paid|reviewed|viewed|seen|submitted|processed|sorted|labell?ed|tagged|archived)';
// 「Linear issues are not yet assigned automatically」처럼 문장의 서술이 「not yet」이면 기능의 미지원일 수 있다.
const pendingEnglishItem = new RegExp(
  String.raw`((?:\b${englishContent} (?:that|which)|\bwhich ${englishContent}) (?:are|were|have|has)|\b${englishContent}(?:(?: (?:that|which))? (?:you|they|your \p{L}+) (?:have|has))?) not yet (?=(?:been )?${itemState}\b(?! automatically\b))`,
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
  return ![futureTime, productChange, productUpdate, namedProductUpdate].some(pattern => pattern.test(action));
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
      current.replace(pattern, matched => {
        const action = matched.replace(itemDueDate, 'due');
        return describesAutomation(action) ? action.replace(/\bwill\b/iu, 'does') : matched;
      }),
    text.replace(configuredTiming, 'can').replace(pendingEnglishItem, '$1 ')
  );
  if (futureTime.test(english) || productChange.test(english)) return english;
  return english.replace(scheduledItem, '$1').replace(ownContentAccess, '$1$2 are $3');
}

const contentMaking = '(?:만들|만드|만듭|생성|개설|작성|운영|공유|관리|추가|열|여는|올리|저장|게시|발행|보내)';
const sharingFeature = '(?:기능|설정|옵션)';
const use = '(?:사용|이용|쓰|쓸|써)';
const offer = '(?:제공|지원|공개|출시)';
// 권한을 정한 콘텐츠가 아니라 기능을 주거나 쓴다는 말이 이어지면 그 기능의 이용 제한이다.
const usesFeature = String.raw`[^.!?]*(?<!${koreanContent})(?:을|를)\s+(?:\p{L}+\s+)?${use}`;
const offersFeature = String.raw`[^.!?]*(?:(?<!${koreanContent})(?:을|를)\s+(?:\p{L}+\s+)?${offer}|(?<!${koreanContent})(?:이|가)\s+(?:${offer}|열))`;
const offersOtherFeature = String.raw`[^.!?]*(?<!${koreanContent}|${sharingFeature})(?:을|를)\s+(?:\p{L}+\s+)?${offer}`;

const releaseStage = '(?:AI|알파|베타|프리뷰|미리보기|테스트|시험|시범|실험|얼리)';
const unconfirmedModifier = `(?:${releaseStage}|신규|새|새로운)`;
// 「사전 공개합니다」처럼 사이에 낀 말이 단계적 공개를 뜻할 수 있어, 뜻을 아는 말만 건너뛰고 나머지는 보류한다.
const manner = String.raw`(?:다시|기본적으로|실시간으로|온라인으로|안전하게|자유롭게|간편하게|손쉽게|쉽게|빠르게|편하게|간단히|자세히|함께|같이|동시에|직접|바로|지금|언제든지?|언제나|어디서든|어디서나|한곳에서|한눈에|로그인\s*(?:해|해서|후|하면)|(?:(?:모바일|웹|데스크톱|데스크탑)\s+)?(?:브라우저|앱|웹|모바일|휴대폰|스마트폰)에서)`;
const person =
  '(?:본인|나|자신|소유자|관리자|작성자|편집자|주최자|호스트|멤버|팀원|구성원|회원|직원|동료|친구|가족|게스트|손님|고객|외부인|협업자|협력자|사용자|참여자|참석자|참가자|방장|그룹장|팀장|개설자|운영자|담당자|사람)(?:들)?(?:\\s+본인)?';
const personGroup = String.raw`(?:(?:${koreanContent}|팀|조직|회사|가족|외부|내부|다른|해당|특정)\s+)?`;
const contentAccess =
  '(?:볼|보|열|읽|열람|조회|확인|액세스|접근|접속|들어|입장|참여|참석|편집|수정|작성|달|남길|공유|공개)';
// 「초대받은 고객만 문서를 검색할 수 있습니다」는 기능의 이용 제한일 수 있어, 콘텐츠가 주제어이거나 바로 꾸밈을 받을 때만 읽는 동사다.
const contentUse = `(?:${contentAccess}|대화|시청|들을|듣|감상|검색|찾|다운로드|내려받|업로드|올리|올릴|추가|삭제|복사|복제|이동|인쇄|응답|남기)`;
const alsoDoes = (verb: string) => String.raw`(?:${verb}\p{L}*(?:고|거나)|접속해|들어와|참여해|열어)`;
const accessedObject = String.raw`(?:${koreanContent}|답글|의견|카드)(?:을|를)`;
const betweenWith = (verb: string) =>
  String.raw`(?:(?:${manner}|${alsoDoes(verb)}|${accessedObject}|${personGroup}${person}에게|(?:해당\s+|초대\s+)?${koreanContent}(?:에서|으로|로))\s+){0,3}`;
const between = betweenWith(contentAccess);
const beforeAudience = String.raw`(?:(?:${manner}|(?:해당\s+)?${koreanContent}에|(?:초대\s+)?링크로|이메일로|메일로|별도로|설정에\s+따라|(?:관리자|소유자|작성자)에게|오직|오로지|${personGroup}${person}(?:와|과|이나|나|,|\s+(?:및|또는|혹은)))\s+){0,3}`;
const contentModifier = String.raw`(?:(?:${koreanContent}의?|이|그|해당|하위|특정|모든|각|공유|비공개|비밀|개인|팀|회사|가족|고객|업무|내|내부|외부|화상|중요한|잠긴|숨긴|보관된|전용|유료)\s+)?`;
const audienceName = String.raw`(?:${personGroup}${person}(?:와|과|이나|나|\s+(?:및|또는|혹은))\s+)?${personGroup}(?!\p{L}*테스터)\p{L}+`;
const canDo = String.raw`\s*수\s*있(?:습니다|어|다|고|으며|게|도록|지만|으므로|으니|기)`;
// states는 권한을 말하고 끝나거나 다음 절로 이어지는 서술이고, modifies는 뒤의 명사를 꾸미는 서술이다.
const permissionsWith = (verb: string) => [
  {
    audience: String.raw`초대받은\s+${audienceName}(?<!에게)만(?:이)?`,
    states: String.raw`${verb}(?:\p{L}*${canDo}|\s*가능(?:합니다|해|하(?:다|고|며|게|도록|지만))|\p{L}*(?:합니다|해요|도록|거나))`,
    modifies: String.raw`${verb}(?:\p{L}*(?:\s*수\s*있)?는|\s*가능한)`,
  },
  {
    audience: String.raw`초대받은\s+${audienceName}에게만`,
    states: String.raw`(?:(?:표시|노출|공개|공유)(?:됩니다|돼|되(?:어|며|고|게|도록|므로))|보(?:입니다|여|이(?:며|고|게|도록|므로))|(?:공개|공유)(?:합니다|해요|하(?:거나|도록)|할${canDo}))`,
    // 「고객에게만 공개되는 보드를 제공합니다」의 「에게만」은 제공 대상을 말할 수도 있다.
    modifies: String.raw`(?:(?:표시|노출)되는|보이는|(?:공개|공유)(?:되는|하는|할\s*수\s*있는)(?![^.!?]*(?:을|를)\s+(?:\p{L}+\s+)?${offer}))`,
  },
];
// 「AI 요약은 초대받은 고객만 페이지에서 볼 수 있습니다」의 페이지는 권한을 준 콘텐츠가 아니라 기능을 쓰는 곳이다.
const contentObject = String.raw`${between}(?:${contentModifier}${koreanContent}(?:와|과|이나|나|\s+(?:및|또는))\s+)?${contentModifier}${koreanContent}(?:을|를|이|가|은|는|에|와|과|도)(?!\p{L})`;
const knownNoun = String.raw`(?<!\p{L}|${unconfirmedModifier}\s+(?:\p{L}+\s+){0,2})`;
const contentTopic = (particle: string) => String.raw`(?<=${knownNoun}${koreanContent}${particle}\s+${beforeAudience})`;
// 「AI 번역은 초대받은 고객만 문서를 편집할 수 있습니다」처럼 콘텐츠나 사람이 아닌 주제어가 앞에 있으면 그 기능의 이용 제한이다.
const otherTopic = new RegExp(
  String.raw`(?<!${knownNoun}(?:${koreanContent}(?:에서|에)?|${person})|또|혹|있|없|하|되|않|받|같)(?:에서)?(?:은|는)(?=\s)`,
  'gu'
);
// 사용자가 콘텐츠를 다루는 동사는 가릴 수 없이 많아, 「할 수 있습니다」와 권유에서는 제품이 콘텐츠를 내놓거나 써 보라는 말만 막는다.
const releasing = String.raw`(?:${releaseStage}|제공|지원|공개(?!로\s+(?:전환|변경|바꾸|바꿀)|\s+${koreanContent}로)|출시|재출시|재공개|선보|오픈|도입|런칭|론칭|배포|개방|개시|내놓|발표|소개|시연|활성|켜|켤|받|사전|순차|한정|한시|단독|단계|임시|특별|정식|파일럿|무상|선(?!택|물|정)|차례|점차|점진|조기|부분|제한적|곧|조만간|드디어|이제|가장|누구보다|올해|내년|상반기|하반기|연내|다음|이번|\d+(?:월|분기)|대기자|롤아웃|체험|경험|맛보|맛볼|만나|만날|둘러|살펴|누리|누릴|신청|요청|적용|확대|준비|기대|기다리|기다려|놓치|즐기|즐길|접할|시작(?:하세요|하십시오|해\s*보)|미리\s+(?:보|볼|확인|써))`;
const freeAdverb = String.raw`(?!${releasing}|${use}|수\s|\p{L}*부터\s)(?:같이|많이|명이|원하는|\p{L}*없이|(?!\p{L}+(?:을|를|은|는|이|가)\s)[\p{L}\p{N}]+)\s+`;
// 「대시보드를 개시합니다」처럼 평서형은 제품이 주어일 수 있어 사용자가 하는 일로만 읽는다.
const userTask =
  '(?:만듭|만들|생성|개설|작성|업로드|올립|예약|등록|복사|복제|검색|찾|삭제|지웁|내보|내려받|다운로드|녹화|저장|보관|정리|편집|수정|게시|보냅|공유|관리|구독|고정)';
const userAction = String.raw`(?:${freeAdverb}){0,4}?(?:(?!${releasing}|${use}|있|없|볼|보실|보세요|확인|열람|조회)\p{L}+(?:${canDo}|세요|\s+보세요)|${userTask}\p{L}*(?:니다|해요)(?<!(?:았|었|였|했|됐)습니다))(?!${usesFeature}|${offersFeature})`;
// 「새로 만들 수 있습니다」는 사용자가 콘텐츠를 만드는 일이지만 「새로 공개합니다」는 출시일 수 있다.
const contentHandling = String.raw`(?:${contentMaking}(?!로\s|\p{L}*(?:었|했)습니다)|설정|선택|(?:새로|따로|여러\s*개|\p{L}+별로)\s+(?:만들|만드|생성|개설|작성)(?!\p{L}*(?:었|했)습니다))`;
const invitedPermissions = permissionsWith(contentAccess).map(({ audience, states, modifies }, index) => {
  const used = permissionsWith(contentUse)[index];
  const isFeature = String.raw`${modifies}\s+${sharingFeature}(?:${copula}|(?:을|를)\s+(?:제공|지원))`;
  const sharedContent = String.raw`(?:(?!${releaseStage}\s)\p{L}+\s+){0,2}?${koreanContent}(?:${copula}|\s+${sharingFeature}(?:${copula}|(?:을|를)\s+(?:제공|지원))|(?:을|를)\s+(?:${userAction}|${between}(?:${contentHandling}|(?:제공|지원|통해|활용|${use})(?!${usesFeature}|${offersFeature})))|(?:이|가|은|는|에|에서|로|으로|와|과|도)(?!\p{L})(?!${usesFeature}|${offersFeature}))`;
  const ownPermission = [
    // 콘텐츠가 주제어면 「화이트보드는 고객만 접근할 수 있는 기능입니다」처럼 기능을 소개하는 말일 수 있어 서술만 읽는다.
    String.raw`${contentTopic('(?:은|는|도|에는)')}${audience}\s+${betweenWith(contentUse)}${used.states}(?!${usesFeature}|${offersOtherFeature})`,
    String.raw`${audience}\s+(?:${alsoDoes(contentUse)}\s+){0,2}${used.modifies}\s+${sharedContent}`,
  ];
  const permissionUnderTopic = [
    String.raw`${contentTopic('(?:이|가|을|를)')}${audience}\s+${between}${states}(?!${usesFeature}|${offersOtherFeature})`,
    String.raw`${audience}\s+${contentObject}\s+${between}(?:${states}|${isFeature})(?!${usesFeature}|${offersOtherFeature})`,
    String.raw`${audience}\s+(?:(?:${alsoDoes(contentAccess)}|${accessedObject})\s+){0,2}${modifies}\s+${sharedContent}`,
  ];
  return { ownPermission, permissionUnderTopic };
});
const selectedAudience = String.raw`(?:일부|선정된|선택된)\s*(?:사용자|고객|워크스페이스|관리자)(?:들)?(?:에게|에)만`;
const grantable = String.raw`\p{L}*\s*수\s*있(?:습니다|어요|다|고|으며|게|도록|는\s+${sharingFeature}${copula})`;
const grantedRight = String.raw`(?:(?:${koreanContent}|편집|보기|읽기|쓰기|열람|조회|접근|액세스|수정|작성|삭제|관리|관리자|공유|전용|세부|다른)\s+){0,2}권한`;
const grantedAccess = String.raw`${selectedAudience}\s+(?:${koreanObject}\s+(?:공개|공유|보여\s*줄)|${grantedRight}(?:을|를)\s+(?:줄|부여|설정))(?:${grantable}|하(?:거나|도록))(?!${usesFeature}|${offersFeature})`;
const sharingPattern = (alternatives: string[]) =>
  new RegExp(String.raw`(?<!\p{L})(?:${alternatives.join('|')})`, 'gu');
const contentSharing = sharingPattern([
  ...invitedPermissions.flatMap(({ ownPermission }) => ownPermission),
  grantedAccess,
]);
// 앞에 온 주제어가 기능이면 그 기능의 이용 제한이 되는 어순이다.
const sharingUnderTopic = sharingPattern(
  invitedPermissions.flatMap(({ permissionUnderTopic }) => permissionUnderTopic)
);

// 「현재 초대받은 고객에게만 공개됩니다」처럼 시점을 한정하면 아직 일부에게만 제공하는 기능일 수 있다.
// 「지금 …페이지를 만들어 보세요」의 「지금」은 권유일 뿐이다.
const provisionalTiming = new RegExp(
  String.raw`(?<!\p{L})(?:${[
    String.raw`현재|지금(?!\s[^.!?]*${contentMaking}\p{L}*\s*보세요)|우선(?!순위)|먼저|당분간|한동안|일단|아직|곧(?!\p{L})|조만간|한시적|앞서`,
    String.raw`점차|순차적|단계적|순서대로|시범|처음에는|초기에는|첫\s*(?:\d|단계|달)|\d+차로`,
    String.raw`알파(?!벳)|베타|프리뷰|파일럿|얼리\s*액세스|(?:테스트|시험)(?:에서는|\s*(?:기간|단계|운영))`,
    String.raw`대기자|웨이트리스트|신청(?:자|\s*후|하면|하신)|예정(?!된)|때까지`,
    String.raw`(?:오늘|이번\s*(?:주|달|분기)|올해|내년|연|[상하]반기|\d+월(?:\s*\d+일)?)\s*(?:말\s*)?(?:부터|까지|에는|에만)`,
    String.raw`다음\s*(?:달|주|분기)(?!\s*${contentModifier}${koreanContent})`,
    String.raw`정식\s*(?:출시|버전|서비스|오픈|공개)|출시(?:는|일)|(?:출시|공개|오픈)\s*(?:초기|전|첫|기념|직후|이후|후)`,
  ].join('|')})`,
  'u'
);

/**
 * 「초대받은 사람만 볼 수 있는 보드」처럼 공유한 콘텐츠의 권한을 말하는 표현을 지운 문장을 돌려준다.
 * `endsWithProduct`는 주제어까지의 글이 조사 대상 이름으로 끝나는지 답한다.
 */
export function withoutContentSharing(statement: string, endsWithProduct: (text: string) => boolean): string {
  return statement.replace(/[^.!?]+/gu, sentence => {
    if (provisionalTiming.test(sentence)) return sentence;
    const featureTopic = Array.from(sentence.matchAll(otherTopic)).find(
      topic => !endsWithProduct(sentence.slice(0, topic.index))
    );
    return sentence
      .replace(sharingUnderTopic, (matched, offset: number) =>
        featureTopic && featureTopic.index < offset ? matched : ''
      )
      .replace(contentSharing, '');
  });
}
