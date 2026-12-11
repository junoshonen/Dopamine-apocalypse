// 일대기(왜 도파민 아포칼립스인지)의 처음 내용. 데이터베이스에 일대기가 없을 때 이 내용을 보여 준다.

export const DEFAULT_CHRONICLE = {
  updated: "2026-11-30",
  // 인물 지도: core=true인 세 사람이 가운데 삼각형, 나머지는 연결된 사람 바깥으로 퍼져 나간다.
  crew: [
    { id: "seokjin", name: "윤석진", core: true, role: "", story: "", traits: [] },
    { id: "junho", name: "박준호", core: true, role: "생존자 네트워크 창립자", story: "", traits: [] },
    { id: "hyunwoo", name: "최현우", core: true, role: "", story: "", traits: [] }
  ],
  links: [
    { from: "seokjin", to: "junho", label: "" },
    { from: "junho", to: "hyunwoo", label: "" },
    { from: "hyunwoo", to: "seokjin", label: "" }
  ],
  world: {
    q: "왜 도파민 아포칼립스입니까?",
    a: ["정해진 도파민에서 벗어납니다.", "폰은 맡기고, 아무 데나 가서, 하고 싶은 걸 하면서 레이브합니다."]
  },
  records: []
};
