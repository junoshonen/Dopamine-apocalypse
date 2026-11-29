#!/usr/bin/env python3
"""도파민 아포칼립스 자동 정리 봇 (하루 한 번, Claude 예약 작업이 실행).

  python3 bot/sync.py fetch KEY.json > bundle.json   새로 바뀐 회의록·정리 안 된 낙서·현재 일대기를 꺼낸다
  python3 bot/sync.py apply KEY.json bundle.json patch.json   Claude가 만든 da-patch를 반영하고 기록을 남긴다

KEY.json 은 Firebase 서비스 계정 키. 절대 공개 저장소에 두지 않는다.
필요: pip install google-auth requests
"""
import json, sys, datetime as dt
import requests
from google.oauth2 import service_account
from google.auth.transport.requests import Request

PROJECT = "dopamine-apocalypse"
BASE = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents"
CATS = ["회의록", "행사 기획", "섭외", "물류", "안전", "예산", "기타"]


def session(key):
    c = service_account.Credentials.from_service_account_file(key, scopes=["https://www.googleapis.com/auth/datastore"])
    c.refresh(Request())
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {c.token}"
    return s


# Firestore 값 <-> 파이썬 값
def dec(v):
    if "stringValue" in v: return v["stringValue"]
    if "integerValue" in v: return int(v["integerValue"])
    if "doubleValue" in v: return v["doubleValue"]
    if "booleanValue" in v: return v["booleanValue"]
    if "nullValue" in v: return None
    if "timestampValue" in v: return v["timestampValue"]
    if "arrayValue" in v: return [dec(x) for x in v["arrayValue"].get("values", [])]
    if "mapValue" in v: return {k: dec(x) for k, x in v["mapValue"].get("fields", {}).items()}
    return None


def enc(x):
    if x is None: return {"nullValue": None}
    if isinstance(x, bool): return {"booleanValue": x}
    if isinstance(x, int): return {"integerValue": str(x)}
    if isinstance(x, float): return {"doubleValue": x}
    if isinstance(x, str): return {"stringValue": x}
    if isinstance(x, list): return {"arrayValue": {"values": [enc(i) for i in x]}}
    if isinstance(x, dict): return {"mapValue": {"fields": {k: enc(v) for k, v in x.items()}}}
    return {"stringValue": str(x)}


def doc_id(d): return d["name"].rsplit("/", 1)[1]


def list_docs(s, col):
    out, token = [], None
    while True:
        r = s.get(f"{BASE}/{col}", params={"pageSize": 300, **({"pageToken": token} if token else {})})
        if r.status_code == 404: return out
        r.raise_for_status()
        j = r.json()
        out += [{"id": doc_id(d), **{k: dec(v) for k, v in d.get("fields", {}).items()}} for d in j.get("documents", [])]
        token = j.get("nextPageToken")
        if not token: return out


def get_doc(s, path):
    r = s.get(f"{BASE}/{path}")
    if r.status_code == 404: return None
    r.raise_for_status()
    return {k: dec(v) for k, v in r.json().get("fields", {}).items()}


def set_doc(s, path, data, merge_fields=None):
    params = [("updateMask.fieldPaths", f) for f in merge_fields] if merge_fields else None
    r = s.patch(f"{BASE}/{path}", params=params, json={"fields": {k: enc(v) for k, v in data.items()}})
    r.raise_for_status()


def now(): return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def fetch(key):
    s = session(key)
    meta = get_doc(s, "meta/bot") or {}
    since = meta.get("lastRun", "1970-01-01T00:00:00Z")
    rt = [d for d in list_docs(s, "roundtable") if str(d.get("updatedAt", "")) > since and d.get("updatedBy") != "자동 정리 봇"]
    scrib = [d for d in list_docs(s, "scribbles") if not d.get("processed")]
    chron = get_doc(s, "chronicle/main")
    bundle = {
        "type": "da-bundle", "startedAt": now(), "since": since,
        "roundtable_changed": [{k: d.get(k) for k in ("id", "title", "cat", "body", "updatedAt", "updatedBy")} for d in rt],
        "scribbles": [{"id": d["id"], "by": d.get("name"), "at": d.get("createdAt"), "text": d.get("text")} for d in scrib],
        "chronicle": chron, "chronicle_missing": chron is None,
    }
    json.dump(bundle, sys.stdout, ensure_ascii=False, indent=1)


def apply(key, bundle_path, patch_path):
    s = session(key)
    bundle = json.load(open(bundle_path, encoding="utf-8"))
    p = json.load(open(patch_path, encoding="utf-8"))
    assert p.get("type") == "da-patch", "da-patch가 아닙니다"
    before = get_doc(s, "chronicle/main")
    changed = []
    if p.get("chronicle"):
        if before is None:
            raise SystemExit("일대기 문서가 아직 없습니다. 관리자가 원탁에서 '기획서 #001로 채우기'를 먼저 눌러야 합니다.")
        after = {**before, **p["chronicle"], "updated": dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).strftime("%Y-%m-%d")}
        set_doc(s, "chronicle/main", after)
        changed.append("일대기")
    for d in p.get("roundtable", []):
        rid = d.get("id") or "bot-" + dt.datetime.now().strftime("%Y%m%d%H%M%S%f")
        set_doc(s, f"roundtable/{rid}", {"title": d.get("title") or "제목 없음", "cat": d.get("cat") if d.get("cat") in CATS else "기타",
                                         "body": d.get("body") or "", "updatedBy": "자동 정리 봇"},
                merge_fields=["title", "cat", "body", "updatedBy"])
        r = s.post(f"{BASE.rsplit('/documents', 1)[0]}/documents:commit", json={"writes": [{"transform": {
            "document": f"projects/{PROJECT}/databases/(default)/documents/roundtable/{rid}",
            "fieldTransforms": [{"fieldPath": "updatedAt", "setToServerValue": "REQUEST_TIME"}]}}]})
        r.raise_for_status()
        changed.append(f"회의록:{d.get('title')}")
    for sid in p.get("processed", []):
        set_doc(s, f"scribbles/{sid}", {"processed": True}, merge_fields=["processed"])
    if changed or p.get("processed"):
        log_id = "log-" + dt.datetime.now().strftime("%Y%m%d%H%M%S")
        set_doc(s, f"botlog/{log_id}", {
            "at": now(), "summary": p.get("summary", ""), "changed": changed,
            "sources": [d["title"] for d in bundle.get("roundtable_changed", [])] + [f"낙서 {len(p.get('processed', []))}개"],
            "before": json.dumps(before, ensure_ascii=False) if before else "", "undone": False})
    set_doc(s, "meta/bot", {"lastRun": bundle["startedAt"], "lastSummary": p.get("summary", "")})
    print("반영 완료:", ", ".join(changed) or "바뀐 것 없음", f"/ 정리한 낙서 {len(p.get('processed', []))}개")


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "fetch": fetch(sys.argv[2])
    elif len(sys.argv) >= 5 and sys.argv[1] == "apply": apply(sys.argv[2], sys.argv[3], sys.argv[4])
    else: print(__doc__); sys.exit(1)
