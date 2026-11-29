# 도파민 아포칼립스 생존자 네트워크 — Claude 정리 규칙

사이트: https://junoshonen.github.io/Dopamine-apocalypse/ (Firebase Firestore)
흐름: 원탁 > 낙서장(일기·역사·회의 재료) → Claude가 세계관은 일대기로, 아이디어는 회의실 > 안건으로 → 관리자가 안건을 체크해 회의 진행 → 회의록 작성 → 의결 → Claude가 의결 사항·안건 상태·일대기를 정리.

## 하루 한 번 자동 정리 (예약 작업, 또는 사용자가 "지금 정리해줘"라고 할 때)

봇 출입증(서비스 계정 키)은 비공개 저장소 `junoshonen/da-bot-key`의 `key.json`. 키 내용을 출력하거나 채팅·커밋·로그에 옮기지 않는다.

1. `pip install --break-system-packages -q google-auth requests`
2. `python3 bot/sync.py fetch KEY > /tmp/bundle.json`
3. bundle을 읽고 아래 기준으로 `/tmp/patch.json`(da-patch)을 쓴다. 할 게 없으면 `{"type":"da-patch","summary":"정리할 것 없음"}`.
4. `python3 bot/sync.py apply KEY /tmp/bundle.json /tmp/patch.json`
5. 결과를 두세 줄로 보고한다.

## da-patch 형식

```json
{
  "type": "da-patch",
  "summary": "무엇을 왜 바꿨는지 한두 문장",
  "chronicle": { "바꾼 최상위 키만": "world(slogan, source, setting[{t,d}], principles[{t,d}]) 또는 records[{date,title,text}]" },
  "agenda": [ { "title": "안건 이름", "desc": "한 줄 설명", "from": "낙서장 · 작성자", "sources": ["쪽지 id"] } ],
  "agenda_status": { "안건 id": "의결 | 보류 | 대기" },
  "decisions": [ { "text": "의결 내용 한 문장", "meeting": "회의 id", "meetingTitle": "회의 이름", "date": "YYYY-MM-DD", "agendaTitle": "관련 안건" } ],
  "meetings_done": ["의결 정리를 끝낸 회의 id"],
  "processed": ["정리한 쪽지 id (버린 것 포함)"]
}
```
`chronicle`의 키는 통째로 덮어쓴다. world나 records를 고칠 땐 기존 항목을 모두 포함한 전체를 보낸다. crew와 links는 건드리지 않는다.

일대기에는 딱 세 가지만 둔다: **이 세계(설정)** `world.setting`, **이 세계의 규칙** `world.principles`, **재건의 기록** `records`. 아이디어 목록, 용어집, 실무는 일대기에 넣지 않는다.

## 나누는 기준

낙서(scribbles)
- 낙서장은 일기이자 역사다. 재건과 관련해 실제로 있었던 일(거점을 열었다, 장소를 정했다, 처음 모였다 등)은 `records`에 {date, title, text}로 남긴다.
- 이 세계의 설정(무너진 세상의 모습)은 `world.setting`에, 거점에서 지키는 규칙은 `world.principles`에 반영한다. 확정된 것만 넣는다.
- 해 보자는 제안, 정해야 할 것, 실무(날짜·장소·섭외·물류·예산·안전)는 `agenda`로 올린다. 기존 안건과 겹치면 새로 만들지 않는다.
- 정리한 쪽지 id는 모두 `processed`에. 버린 쪽지와 이유는 보고에 적는다.

의결 요청된 회의(meetings_to_decide)
- `notes`를 읽고 결정된 것을 `decisions`로 뽑는다. `quick`과 `existing_decisions_for_those`에 이미 있는 건 다시 넣지 않는다.
- 각 안건의 결과를 `agenda_status`로: 결정됨 → "의결", 미뤄짐 → "보류", 다루지 못함 → "대기".
- 결정 중 공개해도 되는 것은 일대기에 반영한다: 새 규칙은 `world.principles`, 세계 설정은 `world.setting`, 실제로 일어난 재건(거점 개최 확정, 장소 확정 등)은 `records`. 연락처·금액·주소 같은 내부 정보는 옮기지 않는다.
- 다 정리한 회의 id는 `meetings_done`에.

공통
- 쪽지나 회의록에 없는 사실은 지어내지 않는다.
- `crew`의 역할·서사·특징은 본인이 쓴 내용이 있을 때만 옮긴다.
