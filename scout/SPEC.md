# Dopamine Apocalypse · 탐험 탭 + 장소 탐색 공유 제안서 (v2)

이 문서는 사이트를 만드는 AI 에이전트에게 주는 작업 지시서다. 대상 사이트는 <https://junoshonen.github.io/Dopamine-apocalypse/>(GitHub Pages, 구글 로그인, 일대기/광장/원탁)이다.
목표는 두 가지다.
1. 사이트에 "탐험" 기능을 붙인다(지도, 후보, 답사 상태, 기록).
2. **장소 탐색 자체를 누구나 자기 컴퓨터나 자기 AI 에이전트로 돌릴 수 있게** 하고, 그 결과를 사이트에 모은다. 특정인 한 명이 찾은 결과로만 끝내지 않는다.

---

## A. 사이트: 탐험 기능

### A1. 탐험 탭(광장 또는 원탁, 로그인 사용자)
- 지도: Leaflet + OSM 타일을 쓴다. 후보를 핀으로 찍고, 종류마다 아이콘을 다르게 한다(다리 밑 / 폐시설 / 나대지·공터).
- 핀 카드에 넣을 것: 위성사진, 로드뷰 스샷(있으면), 종류, 면적, 점수, 진입 도로, 찾은 사람(`finder`), 메모. 링크는 두 개다.
  - 카카오맵: `https://map.kakao.com/link/map/{name},{lat},{lon}`
  - 카카오 로드뷰: `https://map.kakao.com/link/roadview/{lat},{lon}`
- 상태는 `후보 → 답사예정 → 답사함 → 거점확정 | 탈락`이다. 아이디어 도감의 상태 표시 방식과 맞춘다.
- 필터는 종류, 상태, 최소 면적, 찾은 사람으로 건다.
- "내 주변" 버튼: 브라우저 위치를 한 번만 읽어 거리순으로 정렬한다. 위치는 저장하지 않는다.
- 답사 기록: 사진과 짧은 글을 남긴다. 거점이 확정되면 일대기 "재건 거점 회차"와 연결한다.

### A2. 일대기 › 탐험 기록(공개)
- `답사함`이나 `거점확정` 상태인 곳을 세계관 말투로 보여 준다("거점 후보 #003 · 서쪽 간척 황무지").
- 좌표 공개는 허용한다. 다만 카드에 "사유지·공공부지일 수 있음, 출입 허가 확인" 문구를 고정으로 넣는다.

### A3. 낙서장 연동
- 지금 Claude가 낙서를 일대기와 회의 안건으로 나누는데, 여기에 **"장소"** 분류를 추가한다.
- 장소 쪽지(예: "형도 쪽 가보자")는 탐험 탭 "요청" 목록에 쌓는다. 이 목록이 다음 탐색의 입력이 된다(B5 참고).

### A4. 데이터 저장
- `spots` 컬렉션 하나에 문서 1개 = 후보 1곳으로 저장한다. 원탁에서 이미 쓰는 저장소(Firebase 등)를 그대로 쓴다.
- 결과 파일 업로드 기능: 로그인 사용자가 `spots_*.json` 파일과 이미지를 올리면 병합한다. 같은 `id`는 갱신하고, 새 `id`는 추가한다.
- 병합할 때 사람이 입력한 필드(`status`, `notes`, `public_*`)는 **덮어쓰지 않는다**.
- 업로드할 때 스키마(C절)를 검사해서 형식이 틀린 파일은 거절한다.

---

## B. 장소 탐색: 누구나 돌리는 방법

이 절은 다른 사람의 컴퓨터나 에이전트(Claude Code, Codex, Cursor 등)에 그대로 붙여 넣어 실행하는 용도다. 레포에 `scout/README.md`로 넣어 두는 것을 권한다.

### B1. 준비물
- PC 한 대(Windows/Mac/Linux), Python 3.10 이상, 디스크 2 GB.
- 패키지: `pip install osmium shapely pyproj requests pillow`
- 로드뷰 자동 캡처까지 하려면 `pip install playwright && playwright install chromium`(선택).
- API 키는 필요 없다. 모두 공개 데이터만 쓴다.

### B2. 데이터
- OSM 한국 전체 덤프: <https://download.geofabrik.de/asia/south-korea-latest.osm.pbf>(약 290 MB, 매일 갱신).
- 실시간 Overpass API는 쓰지 않는다. 넓은 범위를 조회하면 502/504 오류가 자주 나서 실제로 실패했다. 덤프를 한 번 받아 로컬에서 분석한다.
- 위성사진: Esri World Imagery 타일(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}`). 후보당 z=18에서 3×3 타일 정도만 받는다. 대량으로 받지 않고, 출처를 표기한다.
- OSM 데이터는 ODbL 라이선스다. 사이트에 "© OpenStreetMap contributors"를 표기한다.

### B3. 후보 종류와 기준(우리가 실제로 쓴 기준)
범위는 위경도 사각형(S, W, N, E)으로 입력한다. 예: 서울과 인접 경기권은 대략 `37.35, 126.70, 37.75, 127.25`.

1. **나대지·공터** (`kind`: brownfield, greenfield, grass, meadow, quarry, landfill, sand, grassland, bare_rock, parking 등)
   - OSM 면(area) 중 `landuse`가 brownfield/greenfield/grass/meadow/quarry/landfill이거나, `natural`이 sand/shingle/bare_rock/grassland/scree이거나, 지상 공영 주차장인 것.
   - 5×5 m 이상 공간이 있는 면이어야 한다. 면을 안쪽으로 2.5 m 줄여도 남아야 한다.
   - 차가 들어갈 수 있는 도로(primary~track, service 포함, `access=private/no`·다리·터널 제외)가 25 m 안에 있어야 한다.
   - 진입 지점 100 m 안에 주거용 건물이나 주거지(`landuse=residential`)가 없어야 한다. 창고·공장·비닐하우스·축사 같은 비주거 건물은 괜찮다.
   - 군사·묘지·종교·학교·상업 용지와 겹치면 제외한다.
2. **다리 밑** (`kind`: bridge): `bridge=*` 도로·철도 중에서, 다리 아래 땅이 나대지·공업지·철도부지·초지인 것. 아래 땅이 물이거나 주거·상업지이면 감점한다.
3. **폐시설** (`kind`: abandoned): `abandoned=*`, `disused=*`, `abandoned:*`, `disused:*`, `building=ruins`, `historic=ruins`, `landuse=brownfield`, 폐철도(`railway=abandoned/disused`). 반경 250 m 안의 건물 수가 적을수록 점수를 올린다.

점수(나대지 기준):
`score = log10(min(면적m², 20000)) + 0.5 × min(주거건물거리m, 400)/400 + 도로가산`
도로가산은 track 0.4, unclassified 0.3, service 0.2이다.
후보끼리 300 m 안에 있으면 점수가 높은 쪽 하나만 남긴다.

### B4. 확인 단계
1. **지오 필터**: 위 기준으로 OSM에서 뽑는다. 수 분 걸린다.
2. **로드뷰 확인**: 상위 후보마다 카카오 로드뷰 링크를 만들고, 진입 도로 쪽 좌표 기준으로 실제 촬영이 있는지 본다. 자동 캡처는 브라우저 자동화(Playwright)로 `https://map.kakao.com/link/roadview/{lat},{lon}`을 열어 스크린샷을 찍는 방식이다. **비공개 내부 API는 쓰지 않는다.** 서비스 약관을 확인하고, 요청 간격을 몇 초 이상 둔다.
3. **위성사진 확인**: 후보 좌표에 빨간 원을 그린 위성사진을 저장한다.
4. **사람/AI 판정**: 사진을 보고 실제로 비어 있는 땅인지, 울타리나 공사 중인 곳은 아닌지 판단해서 `status`와 메모를 단다. OSM은 한국 나대지 표기가 듬성듬성하고 오래된 것도 있어서, 사진 확인은 필수다.

주의: 카카오 로드뷰는 좌표에서 가장 가까운 촬영점을 보여 준다. 그래서 다리 밑 후보는 다리 위 도로 사진이 나오기 쉽다. 이런 곳은 위성사진 위주로 판단하거나, 다리 양옆 40 m 지점에서 찍는다.

### B5. 에이전트에 붙여 넣을 지시문(복사용)
```
너는 장소 탐색 에이전트다. 아래 문서의 B절(장소 탐색) 기준대로 작업한다.
- 범위: S,W,N,E = <여기에 입력>  (또는: 사이트 탐험 탭 "요청" 목록의 지명을 지오코딩해 반경 3 km 사각형)
- 1) Geofabrik 한국 덤프를 받고 pyosmium+shapely로 B3 기준 후보를 뽑아라.
- 2) 상위 40곳의 위성사진(z18, 3x3)과 카카오 로드뷰 링크/스크린샷을 만들어라.
- 3) 사진을 보고 명백히 부적합한 곳(물, 주거지, 공사 중, 울타리)은 status="탈락"으로, 나머지는 "후보"로 둬라.
- 4) C절 스키마의 spots_<날짜>_<내이름>.json과 images/ 폴더를 만들고, 사이트 탐험 탭에서 업로드하라.
- 금지: 비공개 API 사용, 대량 타일 다운로드, 현장 무단 출입 권유. 출처 표기 유지.
- 완료 조건: JSON이 스키마 검사를 통과하고, 후보마다 위성사진 1장 이상과 로드뷰 링크가 있다.
```

---

## C. 공통 데이터 형식(`spots_*.json` = 배열)
```json
{
  "id": "osm:way/472292808",
  "kind": "brownfield",
  "lat": 37.532388,
  "lon": 126.794516,
  "road_lat": 37.532388,
  "road_lon": 126.794516,
  "road": "track",
  "road_dist_m": 0.0,
  "area_m2": 366171,
  "near_res_bld_m": 9999,
  "score": 5.201,
  "name": "",
  "region": "부천·김포 경계",
  "rv_url": "https://map.kakao.com/link/roadview/37.532388,126.794516",
  "rv_date": "2026-10-19",
  "img_sat": "images/01_sat.jpg",
  "img_rv": ["images/01_rv.jpg"],
  "finder": "박준호",
  "found_by": "claude-code",
  "found_at": "2026-11-30T01:00:00+09:00",
  "status": "후보",
  "notes": [],
  "public_title": "",
  "public_story": "",
  "source": "osm-geofabrik"
}
```
- `id`: OSM 객체가 있으면 `osm:way/123`, 사람이 직접 찍은 곳이면 `manual:<lat>,<lon>`이다. 같은 장소는 누가 찾든 같은 `id`가 나오므로 병합 기준으로 쓴다.
- `near_res_bld_m`: 9999는 반경 안에 주거 건물이 없다는 뜻이다.
- 필수 필드는 `id, kind, lat, lon, finder, found_at, status`이고, 나머지는 선택이다.

---

## D. 완료 조건(사이트 쪽)
- 샘플 JSON 3건을 업로드하면 핀 3개가 뜨고, 상태 변경이 저장된다. 같은 파일을 다시 올려도 상태와 메모가 유지된다.
- 서로 다른 `finder` 두 명의 파일이 같은 `id`를 가지면 하나로 합쳐지고, 찾은 사람이 둘 다 표시된다.
- 스키마가 틀린 파일은 이유와 함께 거절된다.
- "내 주변" 버튼은 위치 권한을 거부해도 오류 없이 동작한다.
- 지도 하단에 OSM과 Esri 출처가 표기된다.

## E. 확인이 필요한 것
- 원탁과 광장 데이터를 어디에 저장하는지(Firebase 등), 그리고 업로드 권한을 누구에게 줄지(로그인 전원인지, 관리자만인지).
- 샘플 `spots` JSON은 우리 쪽 서울권 탐색 결과에서 몇 건을 뽑아 따로 전달한다.
