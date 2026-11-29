#!/usr/bin/env python3
"""Dopamine Apocalypse 장소 탐색 에이전트용 연결 도구 (파이썬 기본 라이브러리만 사용, Pillow는 있으면 사진 축소에 씀)

  python3 da_scout.py requests                         대기 중인 탐색 요청 보기 (JSON)
  python3 da_scout.py claim  <요청ID> "메모"            요청을 '탐색 중'으로 바꾸기
  python3 da_scout.py send   <연결키> spots.json [--request <요청ID>]   찾은 장소 보내기
  python3 da_scout.py done   <요청ID> "메모"            요청을 '완료'로 바꾸기
"""
import base64, io, json, os, sys, time, urllib.request, urllib.parse, datetime as dt

PROJECT = "dopamine-apocalypse"
API_KEY = "AIzaSyDjXlA4d3z-LXq0e4u9iJeedi5DWb9-cq4"  # 공개 웹 키 (권한은 사이트 규칙이 지킴)
BASE = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents"
REQUIRED = ["id", "kind", "lat", "lon", "finder", "found_at", "status"]
KINDS = {"bridge", "abandoned", "brownfield", "greenfield", "grass", "meadow", "quarry", "landfill", "sand", "shingle",
         "grassland", "bare_rock", "scree", "parking"}
STATUSES = {"후보", "답사예정", "답사함", "거점확정", "탈락"}


def call(method, url, body=None):
    sep = "&" if "?" in url else "?"
    req = urllib.request.Request(f"{url}{sep}key={API_KEY}", method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        raise SystemExit(f"오류 {e.code}: {e.read().decode()[:400]}")


def enc(x):
    if x is None: return {"nullValue": None}
    if isinstance(x, bool): return {"booleanValue": x}
    if isinstance(x, int): return {"integerValue": str(x)}
    if isinstance(x, float): return {"doubleValue": x}
    if isinstance(x, str): return {"stringValue": x}
    if isinstance(x, list): return {"arrayValue": {"values": [enc(i) for i in x]}}
    if isinstance(x, dict): return {"mapValue": {"fields": {k: enc(v) for k, v in x.items()}}}
    return {"stringValue": str(x)}


def dec(v):
    for k in ("stringValue", "booleanValue", "doubleValue", "timestampValue"):
        if k in v: return v[k]
    if "integerValue" in v: return int(v["integerValue"])
    if "nullValue" in v: return None
    if "arrayValue" in v: return [dec(i) for i in v["arrayValue"].get("values", [])]
    if "mapValue" in v: return {k: dec(i) for k, i in v["mapValue"].get("fields", {}).items()}
    return None


def check(sp):
    for k in REQUIRED:
        if sp.get(k) in (None, ""): return f"필수 칸 없음: {k}"
    if not isinstance(sp["lat"], (int, float)) or not isinstance(sp["lon"], (int, float)): return "lat/lon은 숫자여야 함"
    if not (32 <= sp["lat"] <= 39.5 and 124 <= sp["lon"] <= 132.5): return "좌표가 한국 범위를 벗어남"
    if sp["kind"] not in KINDS: return f"알 수 없는 kind: {sp['kind']}"
    if sp["status"] not in STATUSES: return f"알 수 없는 status: {sp['status']}"
    return ""


def small_image(path, base_dir):
    """로드뷰 스크린샷을 480px JPEG data URI로 줄인다. Pillow가 없거나 파일이 없으면 버린다."""
    if isinstance(path, str) and path.startswith("data:image/"): return path if len(path) < 300_000 else None
    p = os.path.join(base_dir, path) if isinstance(path, str) else None
    if not p or not os.path.exists(p): return None
    try:
        from PIL import Image
        im = Image.open(p).convert("RGB"); im.thumbnail((480, 480))
        buf = io.BytesIO(); im.save(buf, "JPEG", quality=70)
        return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()
    except Exception:
        return None


def cmd_requests():
    j = call("GET", f"{BASE}/scout_requests?pageSize=100")
    out = []
    for d in j.get("documents", []):
        f = {k: dec(v) for k, v in d.get("fields", {}).items()}
        if f.get("status") in ("대기", "탐색 중"):
            out.append({"id": d["name"].rsplit("/", 1)[1], **{k: f.get(k) for k in
                        ("place", "lat", "lon", "radius_km", "kinds", "min_area_m2", "min_res_m", "need_road", "memo", "by", "status")}})
    print(json.dumps(out, ensure_ascii=False, indent=1))


def set_req(rid, status, note):
    fields = {"status": status, "agentNote": note, "agentUpdatedAt": dt.datetime.now(dt.timezone.utc).isoformat()}
    mask = "&".join(f"updateMask.fieldPaths={k}" for k in fields)
    call("PATCH", f"{BASE}/scout_requests/{rid}?{mask}", {"fields": {k: enc(v) for k, v in fields.items()}})
    print(f"요청 {rid} → {status}")


def cmd_send(token, path, request_id=None):
    arr = json.load(open(path, encoding="utf-8"))
    if not isinstance(arr, list): raise SystemExit("파일은 배열이어야 합니다.")
    errs = [(i, e) for i, sp in enumerate(arr) if (e := check(sp))]
    if errs: raise SystemExit("형식 오류:\n" + "\n".join(f"  {i + 1}번째: {e}" for i, e in errs[:20]))
    base_dir = os.path.dirname(os.path.abspath(path))
    for i, sp in enumerate(arr):
        sp = dict(sp)
        sp.pop("img_sat", None)  # 위성사진은 사이트가 좌표로 직접 불러온다
        rv = [x for x in (small_image(u, base_dir) for u in (sp.get("img_rv") or [])) if x][:2]
        sp["img_rv"] = rv
        if request_id: sp["request_id"] = request_id
        doc_id = sp["id"].replace("/", "_").replace(":", "-") + "-" + str(int(time.time() * 1000))
        call("POST", f"{BASE}/spot_inbox/{token}/items?documentId={urllib.parse.quote(doc_id)}", {"fields": {k: enc(v) for k, v in sp.items()}})
        print(f"[{i + 1}/{len(arr)}] 보냄: {sp['id']}")
        time.sleep(0.2)
    print("완료. 관리자가 사이트 탐험 탭을 열면 합쳐집니다.")


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["requests"]: cmd_requests()
    elif a[:1] == ["claim"] and len(a) >= 2: set_req(a[1], "탐색 중", a[2] if len(a) > 2 else "")
    elif a[:1] == ["done"] and len(a) >= 2: set_req(a[1], "완료", a[2] if len(a) > 2 else "")
    elif a[:1] == ["send"] and len(a) >= 3: cmd_send(a[1], a[2], a[a.index("--request") + 1] if "--request" in a else None)
    else: print(__doc__); sys.exit(1)
