# Dopamine Apocalypse · 생존자 네트워크

> 아포칼립스는 이미 왔다. 우리는 재건한다.

도파민 아포칼립스 재건대원들이 각자 폐허에서 살아가는 방식을 남기고 서로 이어지는 생존자 네트워크입니다. 대원은 낙서를 던지고 서사를 읽고, 관리자는 원탁에서 실무를 꾸립니다.

주소: https://junoshonen.github.io/Dopamine-apocalypse/

## 기능

| 공간 | 누가 | 하는 일 |
| --- | --- | --- |
| 일대기 | 누구나 (로그인 불필요) | 세계관과 거점의 규칙, 연대기, 재건 거점 회차, 아이디어 도감, 용어집. Claude가 낙서를 정리해 채운다. |
| 광장 | 로그인한 대원 | 대원들이 생각을 나누는 곳. 생존자 지도(창립 3인 삼각형에서 퍼져 나가는 인물 관계도)와 쪽지(양피지) 게시판. |
| 원탁 > 낙서장 | 관리자만 | 아이디어를 막 던지는 곳. Claude가 정리한 쪽지에는 "정리됨" 도장. Claude 연동 버튼이 여기 있다. |
| 원탁 > 회의록 | 관리자만 | 회의록, 행사 기획, 섭외, 물류, 안전, 예산 같은 세계관 바깥의 실무 자료. 관리자 임명·해제. |
| 설명서 | 누구나 | 일반 이용자 / 관리자용 사용법 (양피지 두루마리). |

- 로그인: 구글 계정 (Firebase Authentication)
- 권한: 최고 관리자는 `OWNER_EMAIL` 한 명. 관리자는 다른 사람을 관리자로 임명·해제할 수 있다. 임명하려면 그 사람이 먼저 한 번 로그인해야 한다.
- Claude 연동: 원탁 > 낙서장 > "정리할 낙서 복사" → Claude 채팅에 붙여 넣고 "정리해줘" → Claude가 준 `da-patch` 덩어리를 붙여 넣고 "정리 결과 반영". 세계관에 맞는 건 일대기로, 실무는 회의록으로 간다.
- 생존자 지도는 관리자가 사람을 누르면 역할·서사·특징을 고치고, 이어진 생존자를 추가할 수 있다. 앞으로 SNS처럼 각자 프로필을 키워 가는 방향으로 확장할 수 있게 인물(`crew`)과 관계(`links`)를 따로 저장한다.

## 처음 설정 (Firebase, 약 10분)

1. https://console.firebase.google.com 에서 **프로젝트 추가** (이름 예: dopamine-apocalypse, 애널리틱스는 꺼도 됨)
2. **빌드 > Authentication > 시작하기 > 로그인 방법 > Google** 을 사용 설정
3. Authentication > **설정 > 승인된 도메인**에 `junoshonen.github.io` 추가
4. **빌드 > Firestore Database > 데이터베이스 만들기** (위치 `asia-northeast3 (서울)`, 프로덕션 모드)
5. Firestore > **규칙** 탭에 이 저장소의 `firestore.rules` 내용을 붙여 넣고 **게시**
6. **프로젝트 설정(톱니) > 일반 > 내 앱 > 웹(</>)** 으로 앱 등록 → 나오는 `firebaseConfig` 값을 `firebase-config.js`에 붙여 넣기
7. 사이트에서 최고 관리자 계정으로 로그인 → 원탁 > 회의록 > **기획서 #001로 채우기**

최고 관리자 주소를 바꾸려면 `firebase-config.js`의 `OWNER_EMAIL`과 `firestore.rules` 안의 주소를 둘 다 바꾼다.

## 파일

- `index.html` 화면과 스타일
- `app.js` 동작 (로그인, 낙서장, 일대기, 원탁, Claude 연동)
- `default-data.js` 일대기 처음 내용, 원탁 시작 자료 (기획서 #001)
- `firebase-config.js` Firebase 연결값과 최고 관리자 주소
- `firestore.rules` 데이터베이스 권한 규칙
- `fonts/` Galmuri 픽셀 폰트 (SIL OFL)
