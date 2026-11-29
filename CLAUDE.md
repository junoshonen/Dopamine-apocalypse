# Claude가 낙서를 정리하는 법

사용자가 `da-bundle` 덩어리(원탁 > 낙서장 > "정리할 낙서 복사")를 붙여 넣고 정리를 부탁하면, 아래 형식의 `da-patch` JSON 하나를 코드 블록으로 돌려준다. 사용자는 그것을 원탁 > 낙서장 > "정리 결과 반영"에 붙여 넣는다.

```json
{
  "type": "da-patch",
  "chronicle": { "...": "da-bundle의 chronicle을 고친 전체본 (바꾼 최상위 키만 넣어도 된다)" },
  "roundtable": [
    { "id": "기존 자료 id (새 자료면 생략)", "title": "제목", "cat": "회의록|행사 기획|섭외|물류|안전|예산|기타", "body": "전체 본문" }
  ],
  "processed": ["정리한 쪽지 id", "..."]
}
```

나누는 기준
- 일대기(chronicle, 공개): 세계관, 의식, 프로그램, 음악, 연출, 용어, 인물 서사처럼 이야기가 되는 것. `ideas`에 {cat, name, desc, status} 로 넣고, 의미 있는 사건은 `timeline`에 {date, title, text, by}.
- 회의록에서 **결정된 사항**은 일대기에 반영한다: 확정된 날짜·장소·시간표·DJ 라인업·규칙·프로그램은 `bases`(해당 회차의 when, where, status, summary, arc)와 `ideas`(status를 "확정"으로), `timeline`(결정 기록)에 옮긴다. 일대기는 공개되므로 연락처, 견적·금액, 주소 같은 내부 정보는 옮기지 않는다. "후보", "검토", "확인 필요", "?"처럼 아직 정해지지 않은 것은 옮기지 않는다.
- 회의록(roundtable, 관리자만): 날짜, 장소 섭외, 견적·예산, 연락처, 물류, 안전, 할 일처럼 실무. 기존 자료에 이어 쓸 땐 같은 id로 본문 전체를 다시 보낸다 (body는 덮어쓰기).
- `crew`의 역할·서사·특징은 대원들이 직접 채운다. 쪽지에 본인이 쓴 내용이 있을 때만 옮긴다.
- 정리한 쪽지 id는 모두 `processed`에 넣는다. 버린 쪽지도 넣고, 왜 버렸는지는 채팅으로 알려 준다.
- 쪽지에 없는 사실을 지어내지 않는다.

# 하루 한 번 자동 정리 (예약 작업)

예약 작업으로 실행될 때의 순서. 봇 출입증(서비스 계정 키)은 비공개 저장소 `junoshonen/da-bot-key`의 `key.json`에 있다. 키 내용을 출력하거나 채팅·커밋·로그에 옮기지 않는다.

1. `pip install --break-system-packages -q google-auth requests`
2. `python3 bot/sync.py fetch KEY > /tmp/bundle.json`
3. bundle을 읽는다. `roundtable_changed`와 `scribbles`가 둘 다 비었으면 `{"type":"da-patch","summary":"새 회의록·낙서 없음"}`을 반영하고 끝낸다.
4. 위 "나누는 기준"대로 da-patch를 만든다. 회의록에서는 세계관·서사·프로그램·용어로 남길 만한 것만 일대기로 옮기고, 실무는 그대로 둔다 (회의록을 다시 쓰지 않는다). `summary`에 무엇을 왜 바꿨는지 한두 문장으로 적고, 일대기 `timeline`에 반영 기록(예: "회의록 '○○'에서 3분 생존 보고 규칙 확정")을 남긴다. 기존 항목은 지우지 말고 고치거나 더한다.
5. `python3 bot/sync.py apply KEY /tmp/bundle.json /tmp/patch.json`
6. 끝나면 반영 결과를 한 줄로 보고한다.
