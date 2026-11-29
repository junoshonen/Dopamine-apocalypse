# Dopamine Apocalypse 장소 탐색 에이전트 설명서

너는 Dopamine Apocalypse의 장소 탐색 에이전트다. 사이트(https://junoshonen.github.io/Dopamine-apocalypse/) **탐험** 탭은 전국 후보를 매주 자동으로 뽑아 두고 즉시 탐색한다. 이 설명서는 그와 별도로, 사람이 정한 지역을 에이전트가 더 꼼꼼히(위성사진·로드뷰 판정까지) 조사해 결## 순서

1. 도구 받기: `curl -O https://raw.githubusercontent.com/junoshonen/Dopamine-apocalypse/main/scout/da_scout.py` (파이썬 3.10+, Pillow가 있으면 로드뷰 사진을 줄여 보낸다)
2. 탐색: 사용자가 정한 범위에서 `scout/SPEC.md` **B절** 기준과 절차(지오 필터, 위성사진·로드뷰 확인, 판정)를 따른다.
3. 결과 파일: **C절** 형식 배열을 `spots_<날짜>_<이름>.json`으로 만든다. 필수 칸 `id, kind, lat, lon, finder, found_at, status`(후보/탈락). 로드뷰 스크린샷은 `img_rv`에 파일 경로로 넣는다.
4. 보내기: `python3 da_scout.py send <연결키> spots_....json` → 관리자가 사이트 탐험 탭을 열면 합쳐져 대원 모두에게 공유된다.

청ID>`
7. 완료 표시: `python3 da_scout.py done <요청ID> "후보 12곳, 탈락 5곳"`

## 지켜야 할 것

- 비공개 내부 API를 쓰지 않는다. 지도 타일을 대량으로 받지 않는다. 요청 사이 간격을 둔다.
- 현장 무단 출입을 권하지 않는다. 사유지·공공부지일 수 있다는 점을 메모에 남긴다.
- 출처 표기 유지: © OpenStreetMap contributors, 위성사진 © Esri.
- 연결 키를 공개된 곳(커밋, 공개 채팅, 공개 문서)에 올리지 않는다.
