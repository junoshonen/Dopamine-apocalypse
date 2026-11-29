#!/usr/bin/env python3
"""Dopamine Apocalypse 탐색 엔진.

사이트 탐험 탭에 올라온 '대기' 탐색 요청을 처리한다. scout/SPEC.md B절 방법 그대로:
Geofabrik 한국 덤프 → 요청 범위만 잘라 → pyosmium + shapely로 B3 기준 후보 추출 → 점수·300m 중복 제거 → 사이트(spots)에 저장.
GitHub Actions(.github/workflows/scout.yml)에서 10분마다 돈다. 직접 돌릴 때:

  FIREBASE_KEY_FILE=key.json python3 scout/engine.py            대기 요청 처리
  python3 scout/engine.py --test area.osm 37.5 126.8 3            파일 하나로 시험 (DB 안 씀)

필요: pip install osmium shapely pyproj requests google-auth, (있으면) osmium-tool
"""
import json, math, os, subprocess, sys, time, warnings, datetime as dt
warnings.filterwarnings("ignore", category=DeprecationWarning)
import requests
import osmium
from shapely import wkb
from shapely.geometry import Point
from shapely.ops import transform
from shapely.strtree import STRtree
from pyproj import Transformer

PBF_URL = "https://download.geofabrik.de/asia/south-korea-latest.osm.pbf"
PBF = os.environ.get("PBF_PATH", os.path.expanduser("~/osm/south-korea-latest.osm.pbf"))
UA = {"User-Agent": "DopamineApocalypse-scout/1.0 (github.com/junoshonen/Dopamine-apocalypse)"}

OPEN_LANDUSE = {"brownfield", "greenfield", "grass", "meadow", "quarry", "landfill"}
OPEN_NATURAL = {"sand", "shingle", "bare_rock", "grassland", "scree"}
ROADS = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service", "track",
         "living_street", "road", "primary_link", "secondary_link", "tertiary_link"}
ROAD_BONUS = {"track": 0.4, "unclassified": 0.3, "service": 0.2}
RES_BUILDINGS = {"house", "apartments", "residential", "detached", "terrace", "dormitory", "semidetached_house", "bungalow"}
EXCL_LANDUSE = {"military", "cemetery", "religious", "commercial", "retail", "education"}
EXCL_AMENITY = {"school", "grave_yard", "place_of_worship", "university", "college", "kindergarten"}
UNDER_OK = {"brownfield", "industrial", "railway", "grass", "meadow", "greenfield", "construction", "farmland"}
UNDER_BAD = {"residential", "commercial", "retail"}

to_m = Transformer.from_crs("EPSG:4326", "EPSG:5179", always_xy=True).transform  # 한국 미터 좌표
to_ll = Transformer.from_crs("EPSG:5179", "EPSG:4326", always_xy=True).transform
wkbf = osmium.geom.WKBFactory()


def is_abandoned(tags):
    for k, v in tags:
        if k in ("abandoned", "disused") or k.startswith("abandoned:") or k.startswith("disused:"): return True
    t = dict(tags)
    return t.get("building") == "ruins" or t.get("historic") == "ruins" or t.get("railway") in ("abandoned", "disused")


class Collect(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.open, self.roads, self.res_pts, self.res_areas, self.excl, self.bridges, self.aband = [], [], [], [], [], [], []
        self.under_ok, self.under_bad, self.water = [], [], []

    def _g(self, f, area=False):
        try: return transform(to_m, wkb.loads(f(), hex=True))
        except Exception: return None

    def way(self, w):
        t = w.tags
        hw, br, rw = t.get("highway"), t.get("bridge"), t.get("railway")
        if hw in ROADS and br in (None, "no") and t.get("tunnel") in (None, "no") and t.get("access") not in ("private", "no"):
            g = self._g(lambda: wkbf.create_linestring(w))
            if g is not None: self.roads.append((g, hw))
        if br not in (None, "no") and (hw or rw):
            g = self._g(lambda: wkbf.create_linestring(w))
            if g is not None and g.length >= 30: self.bridges.append((g, w.id, t.get("name", "")))
        if rw in ("abandoned", "disused"):
            g = self._g(lambda: wkbf.create_linestring(w))
            if g is not None: self.aband.append((g.interpolate(0.5, normalized=True), f"osm:way/{w.id}", t.get("name", ""), "railway"))

    def node(self, n):
        t = n.tags
        if t.get("building") in RES_BUILDINGS:
            self.res_pts.append(transform(to_m, Point(n.location.lon, n.location.lat)))
        if len(t) and is_abandoned(list((x.k, x.v) for x in t)):
            self.aband.append((transform(to_m, Point(n.location.lon, n.location.lat)), f"osm:node/{n.id}", t.get("name", ""), "node"))

    def area(self, a):
        t = a.tags
        osm_id = f"osm:{'way' if a.from_way() else 'relation'}/{a.orig_id()}"
        need = (t.get("landuse") in OPEN_LANDUSE | EXCL_LANDUSE | UNDER_OK | UNDER_BAD | {"reservoir", "residential"}
                or t.get("natural") in OPEN_NATURAL | {"water"} or t.get("waterway") == "riverbank"
                or t.get("amenity") in EXCL_AMENITY | {"parking"} or t.get("building") in RES_BUILDINGS
                or (len(t) and is_abandoned(list((x.k, x.v) for x in t))))
        if not need: return
        g = self._g(lambda: wkbf.create_multipolygon(a))
        if g is None or g.is_empty: return
        lu, nat, am = t.get("landuse"), t.get("natural"), t.get("amenity")
        if t.get("building") in RES_BUILDINGS: self.res_pts.append(g.centroid)
        if lu == "residential": self.res_areas.append(g)
        if lu in EXCL_LANDUSE or am in EXCL_AMENITY: self.excl.append(g)
        if lu in UNDER_OK: self.under_ok.append(g)
        if lu in UNDER_BAD: self.under_bad.append(g)
        if nat == "water" or t.get("waterway") == "riverbank" or lu == "reservoir": self.water.append(g)
        kind = lu if lu in OPEN_LANDUSE else nat if nat in OPEN_NATURAL else None
        if am == "parking" and t.get("parking") in (None, "surface") and t.get("access") not in ("private", "no"): kind = "parking"
        if kind: self.open.append((g, osm_id, kind, t.get("name", "")))
        if is_abandoned(list((x.k, x.v) for x in t)): self.aband.append((g.centroid, osm_id, t.get("name", ""), "area"))


def nearest(tree, geoms, p, maxd):
    if not geoms: return None, 9999
    i = tree.query_nearest(p, max_distance=maxd, return_distance=True)
    if len(i[0]) == 0: return None, 9999
    return int(i[0][0]), float(i[1][0])


def search(pbf, lat, lon, radius_km, cond, label=""):
    c = Collect()
    c.apply_file(pbf, locations=True, idx="flex_mem")
    center = Point(*to_m(lon, lat)); R = radius_km * 1000
    road_g = [g for g, _ in c.roads]; road_tree = STRtree(road_g) if road_g else None
    res_g = c.res_pts + c.res_areas; res_tree = STRtree(res_g) if res_g else None
    excl_tree = STRtree(c.excl) if c.excl else None
    kinds = set(cond.get("kinds") or ["bridge", "abandoned", "open"])
    min_area = max(25, float(cond.get("min_area_m2") or 0)); min_res = float(cond.get("min_res_m") or 100)
    need_road = cond.get("need_road", True)
    out = []

    def res_dist(p):
        if not res_tree: return 9999
        _, d = nearest(res_tree, res_g, p, 400)
        return d

    def excluded(p):
        return bool(excl_tree) and any(c.excl[i].contains(p) for i in excl_tree.query(p))

    def road_near(geom):
        if not road_tree: return None, 9999, geom.centroid
        i, d = nearest(road_tree, road_g, geom, 25)
        if i is None: return None, 9999, geom.centroid
        from shapely.ops import nearest_points
        entry = nearest_points(geom, road_g[i])[0]
        return c.roads[i][1], d, entry

    # 1. 나대지·공터
    if "open" in kinds:
        for g, oid, kind, name in c.open:
            if g.centroid.distance(center) > R: continue
            area = g.area
            if area < min_area or g.buffer(-2.5).is_empty: continue
            road, rd, entry = road_near(g)
            if need_road and road is None: continue
            if excluded(g.representative_point()): continue
            rd_res = res_dist(entry)
            if rd_res < min_res: continue
            score = math.log10(min(area, 20000)) + 0.5 * min(rd_res, 400) / 400 + ROAD_BONUS.get(road, 0)
            out.append(dict(oid=oid, kind=kind, name=name, p=g.representative_point(), entry=entry, road=road, road_dist=rd, area=area, res=rd_res, score=score))
    # 2. 다리 밑
    if "bridge" in kinds:
        utree = STRtree(c.under_ok) if c.under_ok else None
        btree = STRtree(c.under_bad + c.water) if (c.under_bad or c.water) else None
        for g, wid, name in c.bridges:
            p = g.interpolate(0.5, normalized=True)
            if p.distance(center) > R or excluded(p): continue
            ok = bool(utree) and any(c.under_ok[i].contains(p) for i in utree.query(p))
            bad = bool(btree) and any((c.under_bad + c.water)[i].contains(p) for i in btree.query(p))
            rd_res = res_dist(p)
            if rd_res < min_res: continue
            score = 3.0 + (1.0 if ok else 0) - (1.5 if bad else 0) + 0.5 * min(rd_res, 400) / 400 + min(g.length, 300) / 300
            if bad and not ok: continue
            road, rd, entry = road_near(p.buffer(40))
            if need_road and road is None: continue
            out.append(dict(oid=f"osm:way/{wid}", kind="bridge", name=name, p=p, entry=entry, road=road, road_dist=rd, area=None, res=rd_res, score=score))
    # 3. 폐시설
    if "abandoned" in kinds:
        for p, oid, name, _ in c.aband:
            if p.distance(center) > R or excluded(p): continue
            rd_res = res_dist(p)
            if rd_res < min_res: continue
            crowd = len(res_tree.query(p.buffer(250))) if res_tree else 0
            score = 3.0 + (1 - min(crowd, 50) / 50) + 0.5 * min(rd_res, 400) / 400
            road, rd, entry = road_near(p.buffer(30))
            if need_road and road is None: continue
            out.append(dict(oid=oid, kind="abandoned", name=name, p=p, entry=entry, road=road, road_dist=rd, area=None, res=rd_res, score=score))
    # 300m 안 중복 제거, 상위 40곳
    out.sort(key=lambda x: -x["score"]); kept = []
    for x in out:
        if all(x["p"].distance(k["p"]) >= 300 for k in kept): kept.append(x)
        if len(kept) >= 40: break
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).isoformat(timespec="seconds")
    spots = []
    for x in kept:
        lo, la = to_ll(x["p"].x, x["p"].y); elo, ela = to_ll(x["entry"].x, x["entry"].y)
        spots.append({
            "id": x["oid"], "kind": x["kind"], "lat": round(la, 6), "lon": round(lo, 6),
            "road_lat": round(ela, 6), "road_lon": round(elo, 6), "road": x["road"] or "", "road_dist_m": round(x["road_dist"], 1) if x["road"] else None,
            "area_m2": round(x["area"]) if x["area"] else None, "near_res_bld_m": round(x["res"]) if x["res"] < 9999 else 9999,
            "score": round(x["score"], 3), "name": x["name"], "region": label,
            "rv_url": f"https://map.kakao.com/link/roadview/{round(ela, 6)},{round(elo, 6)}",
            "found_at": now, "status": "후보", "source": "osm-geofabrik",
        })
    return spots


def extract(lat, lon, radius_km, out_path):
    """요청 범위만 잘라 낸다 (osmium-tool이 있으면 빠르게, 없으면 전체 파일을 그대로 쓴다)."""
    pad = radius_km + 1
    dlat = pad / 110.54; dlon = pad / (111.32 * math.cos(math.radians(lat)))
    bbox = f"{lon - dlon},{lat - dlat},{lon + dlon},{lat + dlat}"
    try:
        subprocess.run(["osmium", "extract", "-b", bbox, "-s", "complete_ways", PBF, "-o", out_path, "-O"], check=True, capture_output=True)
        return out_path
    except Exception:
        return PBF


def ensure_pbf():
    if os.path.exists(PBF) and time.time() - os.path.getmtime(PBF) < 3 * 86400: return
    os.makedirs(os.path.dirname(PBF), exist_ok=True)
    with requests.get(PBF_URL, stream=True, headers=UA, timeout=120) as r:
        r.raise_for_status()
        with open(PBF, "wb") as f:
            for ch in r.iter_content(1 << 20): f.write(ch)


def geocode(q):
    r = requests.get("https://nominatim.openstreetmap.org/search", params={"q": q, "format": "json", "limit": 1, "countrycodes": "kr", "accept-language": "ko"}, headers=UA, timeout=30)
    j = r.json()
    time.sleep(1.1)
    return (float(j[0]["lat"]), float(j[0]["lon"])) if j else None


def main():
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "bot"))
    import sync
    key = os.environ.get("FIREBASE_KEY_FILE")
    if not key and os.environ.get("FIREBASE_KEY"):
        key = "/tmp/fbkey.json"; open(key, "w").write(os.environ["FIREBASE_KEY"])
    s = sync.session(key)
    reqs = [r for r in sync.list_docs(s, "scout_requests") if r.get("status") == "대기"]
    if not reqs: print("대기 중인 요청 없음"); return
    ensure_pbf()
    for r in reqs[:3]:
        rid = r["id"]
        sync.set_doc(s, f"scout_requests/{rid}", {"status": "탐색 중", "agentNote": "사이트 탐색 엔진이 찾는 중"}, merge_fields=["status", "agentNote"])
        try:
            lat, lon = r.get("lat"), r.get("lon")
            if lat is None and r.get("place"): lat, lon = geocode(r["place"]) or (None, None)
            if lat is None: raise RuntimeError("지역 위치를 찾지 못함")
            rk = min(float(r.get("radius_km") or 3), 20)
            spots = search(extract(lat, lon, rk, "/tmp/area.osm.pbf"), lat, lon, rk, r, r.get("place", ""))
            added = updated = 0
            owner = r.get("uid")
            if not owner: raise RuntimeError("요청한 사람 정보가 없음")
            for sp in spots:
                did = f"{owner}_" + sp["id"].replace("/", "_"); cur = sync.get_doc(s, f"spots/{did}")
                sp.update({"found_by": "사이트 탐색 엔진", "request_id": rid, "owner": owner, "ownerName": r.get("by", "")})
                if cur:
                    keep = {k: cur[k] for k in ("status", "notes", "public_title", "public_story", "shared") if k in cur}
                    finders = list(dict.fromkeys((cur.get("finders") or []) + [r.get("by") or "탐색 엔진"]))
                    sync.set_doc(s, f"spots/{did}", {**cur, **{k: v for k, v in sp.items() if v is not None}, **keep, "finders": finders}); updated += 1
                else:
                    sync.set_doc(s, f"spots/{did}", {**{k: v for k, v in sp.items() if v is not None}, "shared": False, "notes": [], "public_title": "", "public_story": "", "finders": [r.get("by") or "탐색 엔진"]}); added += 1
            note = f"후보 {len(spots)}곳 (새 {added}, 갱신 {updated})"
            sync.set_doc(s, f"scout_requests/{rid}", {"status": "완료", "agentNote": note, "found": len(spots), "lat": lat, "lon": lon}, merge_fields=["status", "agentNote", "found", "lat", "lon"])
            print(rid, note)
        except Exception as e:
            sync.set_doc(s, f"scout_requests/{rid}", {"status": "실패", "agentNote": f"실패: {e}"[:300]}, merge_fields=["status", "agentNote"])
            print(rid, "실패", e)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--test"]:
        f, la, lo, rk = sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
        print(json.dumps(search(f, la, lo, rk, {"kinds": ["bridge", "abandoned", "open"], "min_area_m2": 500, "min_res_m": 100, "need_road": True}, "시험"), ensure_ascii=False, indent=1))
    else:
        main()
