function lines(text: string): string[] {
  return text
    .trim()
    .split('\n')
    .map(line => line.trim());
}

function rows(text: string): string[][] {
  return lines(text).map(line => line.split(' => '));
}

export const registeredFeatures = rows(`
  안 읽은 메시지 모아 보기 => Linear에서 아직 읽지 않은 메시지만 모아 볼 수 있습니다.
  미완료 작업 보기 => Linear는 아직 끝내지 않은 작업을 한곳에 보여 줍니다.
  담당자 추천 => Linear는 아직 담당자가 없는 이슈에 담당자를 추천합니다.
  카드값 예측 => Linear는 다음 달 카드값을 미리 계산해 제공합니다.
  일정 공유 => Linear는 다음 주 일정을 정리해 팀에 공개합니다.
  송금 확인증 => Linear는 송금하면 곧바로 확인증을 제공합니다.
  세금 신고 => Linear는 5월 31일까지 종합소득세 신고를 지원합니다.
  거래 내역 => Linear는 1월 1일부터 3월 31일까지의 거래 내역을 제공합니다.
  모의고사 => Linear는 시험을 준비 중인 학생에게 모의고사를 제공합니다.
  예약 발송 => Linear messages can be set to send at a specific time.
  예약 게시물 => Linear shows posts scheduled for the week on one calendar.
  미처리 이슈 => Linear lists issues that are not yet assigned to a teammate.
  안 읽은 메시지 => Linear shows messages you have not yet read.
  미완료 작업 => Linear groups tasks not yet completed by due date.
  자동 페이지 추가 => When a task is done, Linear will add a new page to your database.
  자동 알림 => If someone mentions you, Linear will automatically open the thread.
  파일 동기화 => The latest version of all your files and folders will be available across every device.
  비공개 보드 => Linear는 초대받은 사람만 볼 수 있는 비공개 보드를 제공합니다.
  페이지 공유 => 초대받은 사용자만 페이지에 액세스할 수 있습니다.
  문서 공유 => Linear에서는 선택된 사용자에게만 문서를 공개할 수 있습니다.
`);

export const heldCsvExportStages = rows(`
  PLANNED => Linear의 CSV export는 곧 출시됩니다.
  PLANNED => Linear의 CSV export는 2026년 3월 1일에 출시됩니다.
  PLANNED => Linear의 CSV export는 곧바로 쓸 수 있도록 다음 달 출시됩니다.
  PLANNED => Linear의 CSV export는 아직 출시되지 않은 기능입니다.
  PLANNED => Linear는 아직 CSV export를 지원하지 않습니다.
  PLANNED => Linear에서는 아직 CSV export를 쓸 수 없습니다.
  PLANNED => Linear에서 아직 읽지 않은 메시지를 내려받는 CSV export는 다음 달 출시됩니다.
  PLANNED => Linear에서 준비 중인 기능은 CSV export입니다.
  PLANNED => Linear는 학생을 위한 CSV export를 준비 중입니다.
  PLANNED => Linear는 다음 달 CSV export를 제공합니다.
  PLANNED => Linear는 다음 달 카드값을 보여 주는 CSV export를 출시합니다.
  PLANNED => Linear는 5월 31일부터 CSV export를 지원합니다.
  PLANNED => Linear는 5월 31일까지 CSV export를 출시합니다.
  PLANNED => Linear CSV export is not yet available.
  PLANNED => Linear CSV export is set to launch in March.
  PLANNED => When the beta ends, Linear will add CSV export for your team.
  PLANNED => When you upgrade, Linear will add CSV export to your workspace.
  PLANNED => If enough people ask, Linear will add CSV export.
  PLANNED => Linear CSV export will be available across every device.
  REVIEW_REQUIRED => Linear의 CSV export는 초대받은 관리자만 이 기능을 사용할 수 있습니다.
  REVIEW_REQUIRED => Linear는 초대받은 고객에게만 CSV export를 제공합니다.
  REVIEW_REQUIRED => Linear는 초대받은 사람만 CSV export를 이용할 수 있습니다.
  REVIEW_REQUIRED => Linear는 선택된 사용자에게만 CSV export를 공개합니다.
`);

export const heldForecastsOfTranslatedFeatures = lines(`
  Linear will add AI summaries when you update the app.
  When you upgrade, Linear will add CSV export to your workspace.
  When you upgrade, Linear will add a calendar view to your workspace.
  When you update, Linear will add a page builder for your team.
  Whenever you update, Linear will introduce the new summary feature for you.
  Your files will be available in AI summaries.
  Linear는 다음 달부터 AI summaries를 지원합니다.
  Linear는 아직 AI summaries를 지원하지 않습니다.
`);

export const heldFeaturesForLimitedUsers = lines(`
  Linear는 현재 일부 사용자에게만 문서를 편집하는 AI 기능을 제공합니다.
  Linear는 선정된 고객에게만 문서를 공유하는 새 기능을 공개합니다.
  선택된 워크스페이스에만 문서를 조회하는 AI 요약이 제공됩니다.
  초대받은 사용자만 문서를 편집하는 AI 기능을 사용할 수 있습니다.
  초대받은 사용자만 문서를 편집하는 AI 요약을 쓸 수 있습니다.
  초대받은 사용자만 볼 수 있는 페이지에서 AI 요약을 제공합니다.
`);

export const heldFeatureStages = lines(`
  Linear의 AI 요약은 아직 일반 사용자에게 보이지 않는 내부 테스트 기능입니다.
  Linear의 AI 요약은 아직 안정화되지 않은 초기 실험 기능입니다.
  Linear의 AI 요약은 아직 다듬어지지 않은 초기 단계입니다.
  Linear는 아직 일부 계정에서 보이지 않는 AI 요약을 소개합니다.
  Linear의 AI 요약은 아직 완료되지 않은 프로젝트입니다.
  Linear의 AI 요약은 아직 완료되지 않은 작업이라 일부만 보입니다.
  Linear의 AI 요약은 아직 정식 버전이 없는 실험 기능입니다.
  Linear는 아직 검증되지 않은 AI 요약을 소개합니다.
  Linear는 5월 31일까지 AI 요약을 제공합니다.
`);

export const heldEnglishLaunches = lines(`
  With the upcoming Linear update, your notes will be available offline.
  In the new version of Linear, your notes will be available offline.
  Your notes will be available offline with the upcoming Linear update.
  Your notes will be available offline once we finish the Linear sync engine.
  After the Linear upgrade, your files will be accessible on all devices.
  After an app update, Linear will add the links to your notes.
  Linear video calls are not yet live.
  Linear video calls are not yet open to everyone.
  Linear video calls are not yet generally available.
  Linear video calls are not yet rolled out.
  Linear video calls are not yet accessible.
  Linear notes are not yet synced across devices.
  Linear documents are not yet translated into Korean.
  Linear issues are not yet assigned automatically.
  Linear video calls that are not yet live appear in the roadmap.
`);

export const registeredItemDescriptions = lines(`
  받은편지함은 아직 읽지 않은 메시지만 모아 보는 기능입니다.
  Linear는 아직 읽지 않은 메시지를 모아 보는 서비스를 제공합니다.
  Linear는 아직 답장하지 않은 고객 문의를 찾아 주는 앱입니다.
  Linear에서 아직 처리되지 않은 요청만 골라 볼 수 있습니다.
  Linear는 아직 팀원이 확인하지 않은 문서를 표시하는 기능을 제공합니다.
  Linear는 아직 마감일이 없는 작업을 모아 두는 기능입니다.
  Linear는 아직 사용하지 않은 쿠폰을 놓치지 않게 알려 줍니다.
  Linear는 아직 답변이 없는 질문을 모아 보는 화면을 제공합니다.
  Linear는 아직 받지 않은 택배를 알려 주는 서비스를 제공합니다.
  Linear는 아직 분류되지 않은 지출을 정리하는 기능입니다.
  Linear는 아직 먹지 않은 약을 알려 줍니다.
  Linear는 다음 달 구독료를 계산해 주는 서비스를 제공합니다.
  Linear에서는 초대받은 팀원만 댓글을 달 수 있습니다.
  Linear는 초대받은 사람만 볼 수 있는 캘린더로 일정을 관리하는 서비스를 제공합니다.
  Linear는 초대받은 멤버만 참여할 수 있는 회의를 여는 서비스입니다.
  Linear는 초대받은 친구만 볼 수 있는 비공개 스토리를 올리는 기능을 제공합니다.
  Linear는 다음 달 카드값을 미리 계산해 주는 서비스를 제공합니다.
  Linear는 다음 달 카드값을 미리 보여 주는 기능입니다.
  Linear에서 다음 달 예산을 미리 정할 수 있습니다.
  Linear는 다음 주 일정을 한눈에 보여 주는 위젯을 제공합니다.
  Linear는 다음 주 회의를 요약하는 AI 기능을 제공합니다.
  Linear는 5월 31일까지 종합소득세 신고를 돕는 서비스를 제공합니다.
  Linear는 5월 31일까지 부가세 납부를 지원하는 기능입니다.
  Linear는 초대받은 사람만 볼 수 있는 보드를 만들어 업무를 관리할 수 있습니다.
  Linear는 초대받은 사람만 볼 수 있는 보드를 만드는 기능입니다.
  Linear는 초대받은 팀원만 편집할 수 있는 문서를 만드는 서비스를 제공합니다.
  Linear에서는 초대받은 사람만 들어올 수 있는 채널에서 업무를 논의할 수 있습니다.
  Linear의 비공개 보드는 초대받은 사람만 볼 수 있는 보드입니다.
  Linear에서는 초대받은 사람만 문서를 편집할 수 있게 설정할 수 있습니다.
  Linear는 초대받은 사람만 문서를 볼 수 있도록 하는 기능을 제공합니다.
  Linear는 선택된 사용자에게만 문서를 공유할 수 있는 기능입니다.
  Linear에서는 일부 사용자에게만 편집 권한을 줄 수 있습니다.
  When you update a task, Linear will add a comment to the issue.
  When you update the status of an issue, Linear will add a comment to the thread.
  When someone posts an update, Linear will add a comment to the project.
  When someone requests a review, Linear will add a comment to the issue.
  If a task is due tomorrow, Linear will add a reminder to your calendar.
  Whenever you upload a new version, Linear will add a link to the page.
  Linear shows which issues are not yet assigned.
  Linear is an inbox for messages you have not yet answered.
  Linear lets you find documents that have not yet been approved.
  All your notes will be available offline.
  비공개 페이지는 초대받은 사람만 볼 수 있습니다.
  비공개 보드는 초대받은 사람만 접근할 수 있습니다.
  페이지를 초대받은 사람만 볼 수 있게 설정할 수 있습니다.
  초대받은 사용자만 이 문서를 볼 수 있습니다.
  Linear의 비공개 채널에는 초대받은 팀원만 들어올 수 있습니다.
  Linear에서는 프로젝트를 초대받은 사람만 열 수 있도록 설정합니다.
  비공개 문서는 기본적으로 초대받은 사람만 편집할 수 있어요.
  비공개 문서는 워크스페이스에 초대받은 사람만 읽을 수 있습니다.
  화상 회의는 초대받은 참석자만 참여할 수 있습니다.
  공유 폴더도 초대받은 사람만 열람할 수 있습니다.
  비공개 앨범이 초대받은 친구만 볼 수 있게 바뀝니다.
  비공개 보드는 초대받은 사람만 함께 편집할 수 있습니다.
  초대받은 사람만 해당 페이지에 접근할 수 있습니다.
  초대받은 팀원만 공유 폴더를 열 수 있어요.
  Linear는 페이지를 초대받은 사람만 볼 수 있게 하는 기능을 제공합니다.
`);

export const heldReleaseStages = lines(`
  Linear의 AI 요약은 아직 완료되지 않은 기능입니다.
  Linear의 AI 요약은 아직 정리되지 않은 문제가 많은 단계입니다.
  Linear의 AI 요약은 아직 읽지 않은 메시지를 지원하지 않습니다.
  Linear의 AI 요약은 아직 처리되지 않은 요청을 다루지 못하는 초기 버전입니다.
  Linear는 아직 사용할 수 없는 AI 요약을 소개합니다.
  Linear는 다음 달 AI 요약을 제공합니다.
  Linear는 다음 달 일정을 정리하는 AI 기능을 출시합니다.
  Linear는 다음 주 회의를 요약하는 AI 기능을 공개합니다.
  Linear는 다음 달부터 카드값을 미리 계산해 주는 서비스를 제공합니다.
  Linear는 5월 31일까지 신청하면 AI 요약을 제공합니다.
  Linear는 아직 사용하지 않는 AI 요약을 소개합니다.
  Linear의 AI 요약은 아직 처리되지 않은 언어가 많은 상태입니다.
  Linear는 아직 완성되지 않은 AI 문서 기능을 제공합니다.
  Linear는 다음 달 일정 관리 서비스를 제공합니다.
  Linear는 7월 25일까지 사전 예약을 한 고객에게 AI 요약을 제공합니다.
  초대받은 사람만 댓글을 요약하는 AI 기능을 쓸 수 있습니다.
  초대받은 고객만 문서를 볼 수 있는 앱을 이용할 수 있습니다.
  Linear는 6월 1일까지 AI 요약 신청을 받고 기능을 제공합니다.
  초대받은 사용자만 접근할 수 있는 문서에서 AI 요약을 지원합니다.
  Linear는 5월 31일까지 신청한 팀에 AI 요약을 제공합니다.
  Linear는 5월 31일까지 신청을 완료하면 AI 기능을 제공합니다.
  Linear는 5월 31일까지 신청을 받아 AI 요약을 제공합니다.
  Linear는 5월 31일까지 접수한 고객에게 서비스를 제공합니다.
  초대받은 사용자만 문서를 요약하는 기능을 이용할 수 있습니다.
  초대받은 사람만 볼 수 있는 페이지에서 AI 기능을 사용할 수 있습니다.
  초대받은 고객만 볼 수 있는 문서를 요약하는 AI 기능을 제공합니다.
  초대받은 팀만 문서를 편집하는 서비스를 이용할 수 있습니다.
  Linear는 초대받은 사용자에게만 문서를 편집하는 기능을 제공합니다.
  Linear는 일부 사용자에게만 문서를 공유할 수 있는 기능을 제공합니다.
  Linear는 선정된 고객에게만 문서를 공유하는 서비스를 제공합니다.
  일부 관리자에게만 문서를 공개하는 설정을 지원합니다.
  When you update to version 5, Linear will add a page to your notes.
  When you update your app, Linear will add a calendar to your workspace.
  When you update Linear, it will add a page to your workspace.
  Once the new version arrives, Linear will add a page to your notes.
  With the next update, Linear will add a page to your notes.
  If enough people request it, Linear will add a calendar to your workspace.
  If you sign up for the beta, Linear will add a page to your workspace.
  Linear documents are not yet approved for offline use.
  Linear tasks are not yet completed by the assistant.
  All your notes will be available offline in the next version.
  이 기능은 초대받은 관리자만 사용할 수 있습니다.
  AI 문서 요약은 초대받은 사람만 볼 수 있습니다.
  문서 요약 기능은 초대받은 팀만 접근할 수 있습니다.
  페이지 분석은 초대받은 사용자만 이용할 수 있습니다.
  페이지 분석은 초대받은 사용자만 볼 수 있습니다.
  AI 문서는 초대받은 사람만 볼 수 있습니다.
  AI 회의 노트는 초대받은 고객만 볼 수 있습니다.
  베타 페이지는 초대받은 사용자만 접근할 수 있습니다.
  비공개 보드는 초대받은 고객만 사용할 수 있습니다.
  AI 요약은 문서에 초대받은 사람만 볼 수 있습니다.
  AI 요약은 페이지에서 초대받은 사용자만 볼 수 있습니다.
  문서는 AI 요약을 초대받은 사용자만 볼 수 있습니다.
  초대받은 사용자만 AI 문서를 볼 수 있습니다.
  초대받은 사용자만 요약을 문서에서 볼 수 있습니다.
  에버노트는 초대받은 사용자만 접근할 수 있습니다.
  비공개 문서는 초대받은 팀만 볼 수 있게 AI 요약을 제공합니다.
`);

export const registeredContentPermissions = lines(`
  비공개 페이지는 초대받은 사람에게만 공개됩니다.
  초대받은 사람만 문서를 볼 수 있는 기능입니다.
  비공개 문서는 초대받은 사람만 실시간으로 편집할 수 있습니다.
  비공개 페이지는 초대받은 사람만 브라우저에서 볼 수 있습니다.
  초대받은 사람에게만 문서를 공유합니다.
  초대받은 사람에게만 공개하는 페이지를 만들 수 있습니다.
  우선순위 보드는 초대받은 사람만 볼 수 있습니다.
  Slack은 초대받은 사람에게만 보이는 비공개 채널을 제공합니다.
  초대받은 사람에게만 표시되는 비공개 페이지를 지원합니다.
  초대받은 사람에게만 노출되는 게시글을 제공합니다.
  초대받은 멤버만 채널에서 메시지를 볼 수 있습니다.
  초대받은 사람만 프로젝트에서 댓글을 달 수 있습니다.
  초대받은 사람만 링크로 회의에 참여할 수 있습니다.
  초대받은 사람만 브라우저에서 문서를 편집할 수 있습니다.
  지금 초대받은 사람만 볼 수 있는 페이지를 만들어 보세요.
  초대받은 사람만 볼 수 있는 페이지를 지금 바로 만들어 보세요.
  비공개 문서는 초대받은 사람만 로그인해 볼 수 있습니다.
  비공개 문서는 초대받은 사람만 로그인 후 볼 수 있습니다.
  비공개 문서는 초대받은 사람만 모바일 앱에서 볼 수 있습니다.
  초대받은 팀원만 문서를 동시에 편집할 수 있습니다.
  초대받은 사람만 고객 페이지를 볼 수 있습니다.
  초대받은 사람만 잠긴 페이지를 볼 수 있습니다.
  초대받은 가족 구성원만 앨범을 볼 수 있습니다.
  비공개 페이지는 이메일로 초대받은 사람만 볼 수 있습니다.
  비공개 페이지는 초대 링크로 초대받은 사람만 볼 수 있습니다.
  비공개 채널은 설정에 따라 초대받은 사람에게만 표시됩니다.
  비공개 채널은 관리자에게 초대받은 사람만 볼 수 있습니다.
  초대받은 사람만 볼 수 있는 페이지를 여러 개 만들 수 있습니다.
  초대받은 사람만 볼 수 있는 페이지를 팀별로 만들 수 있습니다.
  초대받은 사람만 볼 수 있는 페이지를 새로 만들 수 있습니다.
  초대받은 사람만 볼 수 있는 페이지를 간단히 만듭니다.
  비공개 문서는 초대받은 사람만 초대 링크로 볼 수 있습니다.
  초대받은 사람만 볼 수 있는 페이지를 설정할 수 있습니다.
  초대받은 사람만 볼 수 있는 페이지를 활용해 협업합니다.
  일부 사용자에게만 관리자 권한을 부여할 수 있습니다.
  일부 사용자에게만 읽기 전용 권한을 줄 수 있습니다.
  비공개 문서는 초대받은 사람만 보고 편집할 수 있습니다.
  초대받은 사람만 문서를 보고 편집할 수 있습니다.
  비공개 문서는 초대받은 사람만 열람하고 수정할 수 있습니다.
  비공개 문서는 초대받은 팀원만 보거나 댓글을 달 수 있습니다.
  비공개 페이지는 본인과 초대받은 사람만 볼 수 있습니다.
  비공개 채널은 소유자와 초대받은 멤버만 볼 수 있습니다.
  비공개 채널은 오직 초대받은 멤버만 볼 수 있습니다.
  비공개 채널은 초대받은 멤버와 관리자만 볼 수 있습니다.
  비공개 프로젝트는 소유자, 관리자, 초대받은 멤버만 볼 수 있습니다.
  비공개 문서는 초대받은 친구나 가족에게만 공개되므로 안전합니다.
  초대받은 사람만 볼 수 있는 동영상을 업로드할 수 있습니다.
  초대받은 사람만 볼 수 있는 회의를 예약할 수 있습니다.
  초대받은 멤버와 관리자만 참여할 수 있는 회의를 시작할 수 있습니다.
  초대받은 사람만 볼 수 있는 일정을 등록할 수 있습니다.
  초대받은 사람만 볼 수 있는 링크를 복사할 수 있습니다.
  초대받은 사람만 볼 수 있는 보드를 무료로 만들 수 있습니다.
  초대받은 사람만 볼 수 있는 페이지를 쉽고 빠르게 만들 수 있습니다.
  초대받은 사람만 보고 편집할 수 있는 문서를 휴지통에서 복원해 보세요.
  초대받은 사람만 볼 수 있는 채널을 언제든지 공개 채널로 바꿀 수 있습니다.
  관리자는 초대받은 사람만 페이지를 볼 수 있게 설정할 수 있습니다.
`);

export const permissionsNamingProduct = rows(`
  노션 => 노션에서는 초대받은 사용자만 페이지에 액세스할 수 있습니다. => https://notion.example/
  네이버 카페 => 네이버 카페에서는 초대받은 멤버만 게시글을 볼 수 있습니다. => https://cafe.example/
  GitHub => GitHub에서는 초대받은 사용자만 프로젝트를 볼 수 있습니다. => https://github.example/
  Google Docs => Google Docs는 초대받은 사람만 문서를 볼 수 있게 합니다. => https://docs.example/
`);

export const heldInvitedOffers = lines(`
  화이트보드는 초대받은 고객만 접근할 수 있는 기능입니다.
  문서는 초대받은 고객만 볼 수 있는 기능입니다.
  화이트보드는 현재 초대받은 고객에게만 공개됩니다.
  현재 초대받은 고객에게만 대시보드가 공개됩니다.
  대시보드는 현재 초대받은 고객만 접근할 수 있습니다.
  AI 요약은 초대받은 고객만 페이지에서 볼 수 있습니다.
  문서 요약은 초대받은 고객만 링크로 공유할 수 있습니다.
  신규 폴더는 초대받은 고객만 링크로 볼 수 있습니다.
  문서는 초대받은 고객만 베타에서 볼 수 있습니다.
  출시 초기에는 초대받은 고객에게만 대시보드를 공개합니다.
  대시보드는 출시 초기에는 초대받은 고객만 볼 수 있습니다.
  정식 출시 전까지는 초대받은 고객만 화이트보드에 접근할 수 있습니다.
  화이트보드는 정식 출시 전까지 초대받은 고객에게만 공개됩니다.
  지금은 초대받은 고객만 대시보드를 볼 수 있으니 신청해 보세요.
  초대받은 고객만 페이지에서 AI 요약을 볼 수 있습니다.
  대시보드는 초대받은 일부 고객만 볼 수 있습니다.
  일부 고객에게만 사전 이용 권한을 부여할 수 있습니다.
  초대받은 고객만 볼 수 있는 대시보드를 시범 운영합니다.
  초대받은 고객만 볼 수 있는 대시보드를 새로 공개합니다.
  초대받은 고객만 볼 수 있는 대시보드를 새로 선보입니다.
  초대받은 고객에게만 대시보드를 새로 공개합니다.
  초대받은 고객에게만 개편된 대시보드를 공개합니다.
  대시보드는 사전에 초대받은 고객에게만 공개됩니다.
  초대받은 고객만 볼 수 있는 대시보드를 출시합니다.
  초대받은 고객만 볼 수 있는 대시보드 기능을 시범 제공합니다.
  문서는 초대받은 고객만 AI로 편집할 수 있습니다.
  문서는 초대받은 고객만 요약을 볼 수 있습니다.
  초대받은 고객에게만 AI 요약을 공유합니다.
  초대받은 고객에게만 새 대시보드를 공개합니다.
  초대받은 고객에게만 대시보드가 공개되었습니다.
  초대받은 고객에게만 문서를 공유하는 기능을 제공합니다.
  초대받은 고객에게만 공개되는 대시보드를 제공합니다.
  초대받은 고객에게만 공개하는 화이트보드 기능을 제공합니다.
  초대받은 고객에게만 문서를 편집할 수 있는 기능을 제공합니다.
  초대받은 베타 사용자만 페이지를 볼 수 있습니다.
  초대받은 테스터만 페이지에 접근 가능합니다.
  초대받은 고객만 볼 수 있는 대시보드를 드디어 이용할 수 있습니다.
  초대받은 고객만 볼 수 있는 대시보드를 남들보다 일찍 볼 수 있습니다.
  초대받은 고객만 볼 수 있는 대시보드를 미리 둘러보세요.
  초대받은 고객만 볼 수 있는 대시보드를 사전 공개합니다.
  초대받은 고객만 볼 수 있는 대시보드를 점진적으로 엽니다.
  초대받은 고객만 볼 수 있는 대시보드를 활성화합니다.
  초대받은 고객만 볼 수 있는 대시보드를 새로 만들었습니다.
  초대받은 고객과 파트너만 볼 수 있는 대시보드를 체험해 보세요.
  베타 기간에는 초대받은 고객만 대시보드를 보고 편집할 수 있습니다.
  3월까지 초대받은 고객만 대시보드를 볼 수 있습니다.
  대기자 명단에서 초대받은 고객만 대시보드를 볼 수 있습니다.
  첫 단계에서는 관리자와 초대받은 고객만 대시보드를 볼 수 있습니다.
  대시보드는 초대받은 고객만 볼 수 있으며 순차적으로 확대됩니다.
  대시보드는 초대받은 고객만 볼 수 있으며 정식 출시는 하반기입니다.
  AI 요약은 관리자와 초대받은 고객만 보고 편집할 수 있습니다.
  AI 검색은 초대받은 고객만 문서를 검색할 수 있습니다.
  오프라인 저장은 초대받은 고객만 동영상을 다운로드할 수 있습니다.
  AI 번역은 초대받은 고객만 파일을 업로드할 수 있습니다.
  AI 요약은 초대받은 고객만 문서에 추가할 수 있습니다.
  AI 요약은 초대받은 고객만 문서를 편집할 수 있습니다.
  오프라인 저장은 동영상을 초대받은 고객만 다운로드할 수 있습니다.
  AI 문서는 초대받은 고객만 파일을 편집할 수 있습니다.
  초대받은 고객만 문서와 대화할 수 있습니다.
  초대받은 고객만 문서를 검색하고 편집할 수 있습니다.
  초대받은 고객만 문서를 검색할 수 있는 페이지를 제공합니다.
  초대받은 고객만 볼 수 있는 대시보드를 기대해 보세요.
  초대받은 고객만 볼 수 있는 대시보드를 놓치지 마세요.
  초대받은 고객만 볼 수 있는 대시보드를 마음껏 즐길 수 있습니다.
  초대받은 고객만 볼 수 있는 대시보드를 빠르게 접할 수 있습니다.
  초대받은 고객만 볼 수 있는 대시보드를 시작하세요.
  초대받은 고객만 볼 수 있는 대시보드를 지금 시작해 보세요.
  Copilot은 초대받은 고객만 문서를 편집할 수 있습니다.
  AI 팀원은 초대받은 고객만 문서를 편집할 수 있습니다.
  Linear AI는 초대받은 고객만 문서를 편집할 수 있습니다.
`);

export const confirmedKoreanReleases = lines(`
  2026년 3월 2일, Linear의 AI 요약이 출시되었습니다.
  2026년 3월 2일, Linear의 AI 요약이 출시됐습니다.
  2026년 3월 2일, Linear AI 요약 기능이 출시됐어요.
  2026년 3월 2일 Linear의 AI 요약이 정식 오픈했습니다.
  2026년 3월 2일, Linear가 AI 요약을 정식으로 오픈했습니다.
  2026년 3월 2일, Linear의 AI 요약이 정식 출시했어요.
  2026년 3월 2일, Linear의 AI 요약이 정식 출시되었어요.
  Linear의 AI 요약이 2026년 3월 2일 출시되었습니다.
  2026년 3월 2일, 모든 사용자가 Linear의 AI 요약을 사용할 수 있습니다.
  2026년 3월 2일, 이제 누구나 Linear의 AI 요약을 이용할 수 있어요.
  2026년 3월 2일, Linear의 AI 요약을 모든 사용자가 사용할 수 있습니다.
`);

export const unconfirmedKoreanReleases = lines(`
  2025년 12월 1일, Linear의 AI 요약이 출시되었습니다.
  2025년 12월 1일, 모든 사용자가 Linear의 AI 요약을 사용할 수 있습니다.
  2099년 3월 2일, Linear의 AI 요약이 출시되었습니다.
  2026년 3월 2일, Linear의 PDF 요약이 출시되었습니다.
  2026년 3월 2일, Linear의 AI 요약 템플릿이 출시되었습니다.
  2026년 3월 2일, 모든 사용자가 Linear의 PDF 요약을 사용할 수 있습니다.
  2026년 3월 2일, Notion의 AI 요약이 출시되었습니다.
  2026년 3월 2일, Linear의 AI 요약이 추가되었습니다.
  2026년 3월 2일, Linear의 AI 요약이 출시되지 않았습니다.
  2026년 3월 2일, Linear의 AI 요약이 일부 사용자에게만 출시되었습니다.
  2026년 3월 2일, 모든 사용자가 Linear의 AI 요약을 사용할 수 없습니다.
  2026년 3월 2일, 모든 사용자가 Linear의 AI 요약을 신청할 수 있습니다.
  Linear의 AI 요약이 출시되었습니다.
  모든 사용자가 Linear의 AI 요약을 사용할 수 있습니다.
`);

export const releasesWithoutHold = lines(`
  Linear의 AI 요약이 출시되었습니다.
  Linear에 AI 요약이 새로 출시되었습니다.
  모든 사용자가 Linear의 AI 요약을 사용할 수 있습니다.
  2026년 3월 2일, Linear의 AI 요약이 출시되었습니다.
  2026년 3월 2일, Linear의 AI 요약이 출시되었습니다. 긴 문서를 요약합니다.
  2026년 3월 2일, 모든 사용자가 Linear의 AI 요약을 사용할 수 있습니다. 긴 문서를 요약합니다.
`);

export const supportedConditions = rows(`
  모든 기기에서 할 일을 동기화합니다. => In perfect sync across all your devices
  모든 기기에서 오프라인으로 파일을 봅니다. => Get offline access on all your devices
  모든 기기에서 메모를 엽니다. => Open notes on every one of your devices.
  Sync tasks on all devices. => Sync tasks across all of your devices.
  모든 기기에서 메모를 엽니다. => Open notes on your phone, tablet, and computer.
  모든 기기에서 메모를 엽니다. => 스마트폰, 태블릿, 노트북에서 메모를 볼 수 있습니다.
  구독자에게 유료 뉴스레터를 판매합니다. => Notion lets you offer paid subscriptions to your readers.
  유료 구독을 만들어 판매합니다. => Create subscriptions your readers pay for.
  유료 회원을 한곳에서 관리합니다. => Manage members who pay you.
  Sell paid plans to your members. => Charge your members a monthly price.
  저작권 걱정 없는 무료 음악을 제공합니다. => Notion includes a royalty-free music library.
`);

export const unsupportedConditions = rows(`
  모든 기기에서 무료로 동기화합니다. => In perfect sync across all your devices
  모든 요금제에서 동기화합니다. => In perfect sync across all your devices
  모든 플랫폼에서 동기화합니다. => In perfect sync across all your devices
  모든 기기에서 메모를 엽니다. => Open notes across all your Apple devices.
  모든 기기에서 메모를 엽니다. => Open notes on your phone and tablet.
  모든 기기에서 메모를 엽니다. => Open notes on your computer, but not on your phone or tablet.
  유료 구독에서 뉴스레터를 보냅니다. => Send newsletters to your readers.
  유료 회원에게 뉴스레터 기능을 제공합니다. => Send newsletters to your readers.
  저작권 걱정 없는 음악을 무료로 제공합니다. => Notion includes a royalty-free music library.
  무료 음악을 제공합니다. => Notion includes a music library.
  유료 구독을 판매하는 기능을 무료로 씁니다. => Notion lets you offer paid subscriptions to your readers.
`);

export const unreportedConditions = lines(`
  This action is available on the Business and Enterprise Plans.
  Available to workspaces on our Enterprise plan
  Linear SAML SSO is available on Business and Enterprise plans.
  Linear offers audit logs on Plus, Business, and Enterprise plans.
  Linear includes SSO with the Business plan or higher.
  Linear은 비즈니스 요금제 이상에서 SAML SSO를 제공합니다.
  Linear은 프로 플랜 이용자에게 분석을 제공합니다.
  Linear supports payments only in the US.
  Linear payments are available in the United States only.
  Linear is only available to customers in the U.K.
  Linear은 미국에서만 결제 기능을 지원합니다.
  Linear은 베트남에서만 결제 기능을 지원합니다.
  Linear은 국내 사용자에게만 환급을 제공합니다.
  Linear은 멤버십 회원에게만 오프라인 저장을 제공합니다.
  Linear의 오프라인 저장은 구독자만 사용할 수 있습니다.
  Linear offers downloads exclusively for Premium members.
  Linear의 녹음은 가입자만 쓸 수 있습니다.
  Linear은 안드로이드에서만 위젯을 지원합니다.
  Linear의 위젯은 아이폰 전용입니다.
`);

export const unconditionalUses = lines(`
  미국 드라마를 볼 수 있습니다.
  미국에서 결제할 수 있습니다.
  한국어와 일본어를 지원합니다.
  구독자에게만 공개할 글을 쓸 수 있습니다.
  멤버십 회원을 관리합니다.
  여러 요금제를 비교합니다.
  안드로이드 앱을 만들 수 있습니다.
  Watch the latest shows from the US.
  Plan trips across the US.
  Make travel plans with your friends.
  Import events from Google Calendar.
  Send newsletters to subscribers.
`);

export const homeTitlesNamingProduct = rows(`
  쏘카 => https://www.socar.kr/ => 차가 필요할 땐, 쏘카 | 카셰어링 => https://www.socar.kr/
  당근 => https://www.daangn.com/kr/ => 당신 근처의 당근 => https://www.daangn.com/kr/
  당근 => https://www.daangn.com/ => 당신 근처의 당근 => https://www.daangn.com/kr
  잔디 => https://www.jandi.com/ => 협업툴 잔디(JANDI) - 업무용 메신저 => https://www.jandi.com/
  홈택스 => https://hometax.go.kr/ => 국세청 홈택스 => https://hometax.go.kr/
  채널톡 => https://channel.io/ko => 올인원 AI 메신저 채널톡 => https://channel.io/ko
  뱅크샐러드 => https://banksalad.com/ => 가계부, 자산관리, 뱅크샐러드 => https://banksalad.com/
  쏘카 => https://www.socar.kr/ => 카셰어링 | 차가 필요할 땐, 쏘카 => https://www.socar.kr/
  쏘카 => https://www.socar.kr/ => 카셰어링 - 차가 필요할 땐, 쏘카 => https://www.socar.kr/
  쏘카 => https://www.socar.kr/ => 예약과 반납이 쉬운, 쏘카 | 카셰어링 => https://www.socar.kr/
  쏘카 => https://www.socar.kr/ => 카셰어링 | 쏘카 => https://www.socar.kr/
  뱅크샐러드 => https://banksalad.com/ => 가계부, 자산관리 | 뱅크샐러드 => https://banksalad.com/
  스위트 => https://suite.example/ => 업무용 스위트: 메일, 캘린더, 문서 => https://suite.example/
`);

export const targetEvidence = rows(`
  Notion => Notion에서는 다른 사람과 쉽게 협업할 수 있어요.
  노션 => 노션에서는 댓글을 남길 수 있습니다.
  노션 => 노션에서도 댓글을 남길 수 있습니다.
  노션 => 노션으로는 문서를 함께 쓸 수 있습니다.
  노션 => 노션은 로그인하지 않은 사람도 댓글을 남기게 해 줍니다.
  노션 => 노션은 확인하지 않은 알림을 모아 보여 줍니다.
  노션 => 노션은 인터넷에 연결하지 않아도 문서를 엽니다.
  노션 => 노션에서는 가입하지 않고 문서를 볼 수 있습니다.
  노션 => 노션은 일정을 놓치지 않도록 미리 알려 줍니다.
  노션 => 노션은 다른 사람이 볼 수 없는 개인 페이지를 제공합니다.
  노션 => 노션은 사용되지 않는 파일을 찾아 줍니다.
  노션 => 노션은 로그인하지 않은 사람도 쓸 수 있는 서비스입니다.
  노션 => 노션은 광고가 없는 서비스입니다.
  노션 => 노션은 로그인하지 않는 사람도 쓰는 서비스입니다.
  노션 => 노션은 가입하지 않은 사람도 볼 수 있는 웹 페이지를 제공합니다.
  노션 => 노션은 다른 사람이 볼 수 없는 비공개 메모 기능입니다.
  노션 => 노션은 외부에서 볼 수 없는 비밀 채팅 기능을 제공합니다.
  노션 => 노션은 할 일을 놓치지 않는 일정 관리 앱입니다.
  노션 => 노션은 연결이 끊기지 않는 화상 회의 서비스를 제공합니다.
  노션 => 노션은 인터넷이 없어도 쓸 수 있는 메모 앱입니다.
  노션 => 노션은 쓰지 않는 파일을 정리할 수 있습니다.
  노션 => 노션은 읽지 않은 메시지를 모아 보는 기능입니다.
  노션 => 노션은 읽지 않은 메일 알림 서비스를 제공합니다.
  노션 => 노션은 사용하지 않는 구독 정리 서비스입니다.
  노션 => 노션은 사용하지 않는 계정을 찾아 주는 서비스를 제공합니다.
  런데이 => 런데이는 초보자를 위한 달리기 코칭을 제공합니다.
  런데이 => 런데이는 달리는 동안 심박수를 기록합니다.
  Notion => Notion supports several views, e.g. tables and boards.
  Notion => Notion from Notion Labs, Inc. supports comments.
  Notion => Notion imports tasks, notes, etc. from other apps.
`);

export const unconfirmedSupport = rows(`
  노션 => 노션은 CSV 내보내기를 지원하지 않습니다.
  노션 => 노션에서는 CSV 내보내기를 제공하지 않아요.
  노션 => 노션에서는 CSV를 내보낼 수 없습니다.
  노션 => 노션으로는 CSV 내보내기가 불가능합니다.
  노션 => 노션은 CSV 내보내기를 지원하지 않는 서비스입니다.
  노션 => 노션은 오프라인 모드가 지원되지 않는 서비스입니다.
  노션 => 노션은 오프라인 모드가 제공되지 않는 서비스입니다.
  노션 => 노션은 오프라인 모드 지원이 되지 않는 서비스입니다.
  노션 => 노션은 오프라인 모드 사용이 되지 않는 서비스입니다.
  노션 => 노션은 오프라인 모드가 작동하지 않는 서비스입니다.
  노션 => 노션은 오프라인 모드가 안 되는 서비스입니다.
  노션 => 노션은 오프라인 모드 지원 안 되는 앱입니다.
  노션 => 노션은 CSV 내보내기가 안 됩니다.
  노션 => 노션은 오프라인에서 열리지 않는 웹 서비스입니다.
  노션 => 노션은 오프라인에서 저장되지 않는 메모 앱입니다.
  노션 => 노션은 오프라인에서 저장되지 않는 메모 앱을 제공합니다.
  노션 => 노션은 자동으로 정리되지 않는 이메일 서비스입니다.
  노션 => 노션은 오프라인에서 편집할 수 없는 웹 앱입니다.
  노션 => 노션은 오프라인에서 편집할 수 없는 협업용 웹 앱을 제공합니다.
  노션 => 노션은 파일을 내보내지 못하는 무료 버전입니다.
  노션 => 노션은 오프라인에서 열 수 없는 서비스를 제공합니다.
  노션 => 노션은 표를 인쇄하지 못하는 메모 앱이에요.
  노션 => 노션은 한국어로 번역되지 않은 영어 서비스입니다.
  노션 => 노션은 오프라인 저장이 안 되는 클라우드 메모 앱입니다.
  노션 => 노션은 오프라인 모드가 제공되지 않습니다.
  노션 => 노션은 외부 파일을 열 수 없는 웹 앱입니다.
  노션 => 노션은 인터넷 없이 쓸 수 없는 온라인 협업 도구입니다.
  노션 => 노션은 음성 메모를 녹음할 수 없습니다.
  노션 => 노션은 오프라인 편집이 허용되지 않는 기능입니다.
  노션 => 노션은 오프라인에서 쓸 수 없는 서비스입니다.
  노션 => 노션은 표를 내보내지 못하는 앱이에요.
  노션 => 노션은 로그인하지 않은 사람에게 댓글을 허용하지 않습니다.
  노션 => 노션은 데이터를 내보내지 않고 보관합니다.
  노션 => 에버노트와 달리 노션은 표를 지원합니다. => 노션
  노션 => 에버노트와는 달리 노션에서는 표를 쓸 수 있습니다. => 노션
  노션 => 노션과 달리 에버노트는 표를 지원합니다. => 노션, 에버노트
  노션 => 노션에서는 표를, 에버노트에서는 메모를 쓸 수 있습니다. => 노션, 에버노트
  토스 => 토스뱅크는 대출을 제공합니다.
  토스 => 토스뱅크에서는 대출을 받을 수 있습니다.
  Notion => Notion does not support CSV export.
  Notion => Notion supports tables. Calendar supports boards.
  Notion => Notion integrates with Acme Inc. Calendar supports boards.
`);

export const homeTitlesWithoutProduct = rows(`
  Calendar => https://suite.example/ => Suite: Mail, Calendar and Docs => https://suite.example/
  캘린더 => https://suite.example/ => 스위트: 메일, 캘린더, 문서 => https://suite.example/
  메일 => https://suite.example/ => 스위트: 메일, 캘린더, 문서 => https://suite.example/
  문서 => https://suite.example/ => 스위트 | 메일·캘린더·문서 => https://suite.example/
  캘린더 => https://suite.example/ => 스위트 - 메일과 캘린더 => https://suite.example/
  캘린더 => https://suite.example/ => 메일, 캘린더, 문서 | 스위트 => https://suite.example/
  캘린더 => https://suite.example/ => 스위트 | 메일 및 캘린더 => https://suite.example/
  캘린더 => https://suite.example/ => 스위트: 메일·캘린더 => https://suite.example/
  문서 => https://suite.example/ => 스위트: 메일, 캘린더, 문서 => https://suite.example/
  메일 => https://suite.example/ => 스위트: 메일, 캘린더 => https://suite.example/
  쏘카 => https://www.socar.kr/ => 차가 필요할 땐, 쏘카 => https://www.socar.kr/news/launch
  쏘카 => https://www.socar.kr/ => 카셰어링 안내 => https://www.socar.kr/
  쏘카 => https://www.socar.kr/ => 차가 필요할 땐, 쏘카 => https://blog.example/
`);
