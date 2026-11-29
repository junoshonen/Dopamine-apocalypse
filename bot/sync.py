#!/usr/bin/env python3
"""도파민 아포칼립스 자동 정리 봇 (하루 한 번, Claude 예약 작업이 실행).

  python3 bot/sync.py fetch KEY.json > bundle.json   정리 안 된 낙서, 의결 요청된 회의, 안건, 현재 일대기를 꺼낸다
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


def stamp(s, path, fields):
    """문서의 시각 칸을 서버 시각으로 찍는다."""
    r = s.post(f"{BASE.rsplit('/documents', 1)[0]}/documents:commit", json={"writes": [{"transform": {
        "document": f"projects/{PROJECT}/databases/(default)/documents/{path}",
        "fieldTransforms": [{"fieldPath": f, "setToServerValue": "REQUEST_TIME"} for f in fields]}}]})
    r.raise_for_status()


def new_id(prefix): return prefix + "-" + dt.datetime.now().strftime("%Y%m%d%H%M%S%f")


def fetch(key):
    s = session(key)
    meetings = [m for m in list_docs(s, "meetings") if m.get("status") == "의결 요청"]
    mids = {m["id"] for m in meetings}
    bundle = {
        "type": "da-bundle", "startedAt": now(),
        "scribbles": [{"id": d["id"], "by": d.get("name"), "at": d.get("createdAt"), "text": d.get("text")}
                      for d in list_docs(s, "scribbles") if not d.get("processed")],
        "meetings_to_decide": [{k: m.get(k) for k in ("id", "title", "date", "agenda", "notes", "quick")} for m in meetings],
        "existing_decisions_for_those": [{"text": d.get("text"), "meeting": d.get("meeting")} for d in list_docs(s, "decisions") if d.get("meeting") in mids],
        "agenda": [{k: a.get(k) for k in ("id", "title", "desc", "status")} for a in list_docs(s, "agenda")],
        "chronicle": get_doc(s, "chronicle/main"),
    }
    bundle["chronicle_missing"] = bundle["chronicle"] is None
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
            raise SystemExit("일대기 문서가 아직 없습니다.")
        after = {**before, **p["chronicle"], "updated": dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).strftime("%Y-%m-%d")}
        set_doc(s, "chronicle/main", after)
        changed.append("일대기")
    for a in p.get("agenda", []):
        aid = new_id("ag")
        set_doc(s, f"agenda/{aid}", {"title": a["title"], "desc": a.get("desc", ""), "status": "대기",
                                      "from": a.get("from", "낙서장 · Claude 정리"), "sources": a.get("sources", [])})
        stamp(s, f"agenda/{aid}", ["createdAt"])
    if p.get("agenda"): changed.append(f"안건 {len(p['agenda'])}개")
    for aid, st in (p.get("agenda_status") or {}).items():
        set_doc(s, f"agenda/{aid}", {"status": st}, merge_fields=["status"])
    for d in p.get("decisions", []):
        did = new_id("dc")
        set_doc(s, f"decisions/{did}", {"text": d["text"], "meeting": d.get("meeting", ""), "meetingTitle": d.get("meetingTitle", ""),
                                         "date": d.get("date", ""), "agendaTitle": d.get("agendaTitle", ""), "by": "Claude 정리"})
        stamp(s, f"decisions/{did}", ["createdAt"])
    if p.get("decisions"): changed.append(f"의결 사항 {len(p['decisions'])}건")
    for mid in p.get("meetings_done", []):
        set_doc(s, f"meetings/{mid}", {"status": "의결 완료"}, merge_fields=["status"])
    for sid in p.get("processed", []):
        set_doc(s, f"scribbles/{sid}", {"processed": True}, merge_fields=["processed"])
    if changed or p.get("processed") or p.get("meetings_done"):
        lid = new_id("log")
        set_doc(s, f"botlog/{lid}", {
            "at": now(), "summary": p.get("summary", ""), "changed": changed,
            "sources": [f"낙서 {len(p.get('processed', []))}개"] + [m["title"] for m in bundle.get("meetings_to_decide", []) if m["id"] in p.get("meetings_done", [])],
            "before": json.dumps(before, ensure_ascii=False) if (before and p.get("chronicle")) else "", "undone": False})
    set_doc(s, "meta/bot", {"lastRun": bundle["startedAt"], "lastSummary": p.get("summary", "")})
    print("반영 완료:", ", ".join(changed) or "바뀐 것 없음", f"/ 정리한 낙서 {len(p.get('processed', []))}개 / 의결 완료 회의 {len(p.get('meetings_done', []))}건")


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "fetch": fetch(sys.argv[2])
    elif len(sys.argv) >= 5 and sys.argv[1] == "apply": apply(sys.argv[2], sys.argv[3], sys.argv[4])
    else: print(__doc__); sys.exit(1)
