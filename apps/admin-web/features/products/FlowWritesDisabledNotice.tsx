export function FlowWritesDisabledNotice() {
  return (
    <p role="status" className="text-sm text-destructive break-words [word-break:keep-all]">
      지금은 플로 저장이 꺼져 있습니다. 저장된 플로는 볼 수 있지만 추가·수정·삭제는 할 수 없습니다.
    </p>
  );
}
