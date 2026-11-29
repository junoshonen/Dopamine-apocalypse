#!/usr/bin/env python3
"""전국 후보 장소를 미리 뽑아 지역 조각(타일) 파일로 만든다. scout/SPEC.md B3 기준.

사이트 탐험 탭은 이 조각들을 받아 사용자의 조건(종류·반경·면적·주거지 거리·차 진입)으로 그 자리에서 거른다.
GitHub Actions(.github/workflows/tiles.yml)가 일주일에 한 번 돌려 `tiles` 브랜치에 올린다.

  python3 scout/build_tiles.py <지도.osm.pbf 또는 .osm> <출력 폴더>

조각: 위도·경도 0.1도 칸마다 tiles/t_<위도*10>_<경도*10>.json, 목록은 tiles/index.json
항목: [id, kind, lat, lon, area_m2, road, road_dist_m, near_res_m, score, name, road_lat, road_lon]
  - road가 ""이면 100m 안에 차가 들어갈 길이 없음 (사이트는 '차 진입'이면 road_dist 25m 이하만 남긴다)
  - near_res_m: 가까운 주거 건물·주거지까지 거리, 400 이상이면 400
  - score: SPEC 점수 (나대지는 도로 가산 포함)
"""
import json, math, os, sys, time, warnings, datetime as dt
warnings.filterwarnings("ignore", category=DeprecationWarning)
import osmium
from shapely import wkb
from shapely.geometry import Point
from shapely.ops import transform, nearest_points
from shapely.strtree import STRtree
from pyproj import Transformer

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
MIN_AREA = 100      # 이보다 작은 땅은 아예 빼서 파일을 가볍게
MIN_RES = 30        # 주거지에 이 정도로 붙어 있는 곳은 뺀다
ROAD_SEARCH = 100   # 진입 도로는 이 거리까지 재 둔다

to_m = Transformer.from_crs("EPSG:4326", "EPSG:5179", always_xy=True).transform
to_ll = Transformer.from_crs("EPSG:5179", "EPSG:4326", always_xy=True).transform
wkbf = osmium.geom.WKBFactory()


def abandoned(t):
    for tag in t:
        k = tag.k
        if k in ("abandoned", "disused") or k.startswith("abandoned:") or k.startswith("disused:"): return True
    return t.get("building") == "ruins" or t.get("historic") == "ruins" or t.get("railway") in ("abandoned", "disused")


class Collect(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.open, self.roads, self.road_kind, self.res_pts, self.res_areas = [], [], [], [], []
        self.excl, self.bridges, self.aband, self.under_ok, self.under_bad = [], [], [], [], []

    @staticmethod
    def g(f):
        try: return transform(to_m, wkb.loads(f(), hex=True))
        except Exception: return None

    def way(self, w):
        t = w.tags; hw, br, rw = t.get("highway"), t.get("bridge"), t.get("railway")
        if hw in ROADS and br in (None, "no") and t.get("tunnel") in (None, "no") and t.get("access") not in ("private", "no"):
            g = self.g(lambda: wkbf.create_linestring(w))
            if g is not None: self.roads.append(g); self.road_kind.append(hw)
        if br not in (None, "no") and (hw or rw):
            g = self.g(lambda: wkbf.create_linestring(w))
            if g is not None and g.length >= 30: self.bridges.append((g, f"osm:way/{w.id}", t.get("name", "")))
        if rw in ("abandoned", "disused"):
            g = self.g(lambda: wkbf.create_linestring(w))
            if g is not None: self.aband.append((g.interpolate(0.5, normalized=True), f"osm:way/{w.id}", t.get("name", "")))

    def node(self, n):
        t = n.tags
        if not len(t): return
        if t.get("building") in RES_BUILDINGS: self.res_pts.append(transform(to_m, Point(n.location.lon, n.location.lat)))
        if abandoned(t): self.aband.append((transform(to_m, Point(n.location.lon, n.location.lat)), f"osm:node/{n.id}", t.get("name", "")))

    def area(self, a):
        t = a.tags; lu, nat, am = t.get("landuse"), t.get("natural"), t.get("amenity")
        resb = t.get("building") in RES_BUILDINGS; ab = abandoned(t)
        if not (resb or ab or lu in OPEN_LANDUSE | EXCL_LANDUSE | UNDER_OK | UNDER_BAD | {"reservoir"} or nat in OPEN_NATURAL | {"water"}
                or t.get("waterway") == "riverbank" or am in EXCL_AMENITY | {"parking"}): return
        g = self.g(lambda: wkbf.create_multipolygon(a))
        if g is None or g.is_empty: return
        oid = f"osm:{'way' if a.from_way() else 'relation'}/{a.orig_id()}"
        if resb: self.res_pts.append(g.centroid)
        if lu == "residential": self.res_areas.append(g)
        if lu in EXCL_LANDUSE or am in EXCL_AMENITY: self.excl.append(g)
        if lu in UNDER_OK: self.under_ok.append(g)
        if lu in UNDER_BAD or nat == "water" or t.get("waterway") == "riverbank" or lu == "reservoir": self.under_bad.append(g)
        kind = lu if lu in OPEN_LANDUSE else nat if nat in OPEN_NATURAL else None
        if am == "parking" and t.get("parking") in (None, "surface") and t.get("access") not in ("private", "no"): kind = "parking"
        if kind: self.open.append((g, oid, kind, t.get("name", "")))
        if ab: self.aband.append((g.representative_point(), oid, t.get("name", "")))


def build(src):
    c = Collect()
    t0 = time.time(); c.apply_file(src, locations=True, idx="flex_mem")
    print(f"읽기 끝 {time.time() - t0:.0f}s · 나대지 {len(c.open)} 다리 {len(c.bridges)} 폐시설 {len(c.aband)} 도로 {len(c.roads)} 주거 {len(c.res_pts)}+{len(c.res_areas)}", flush=True)
    road_t = STRtree(c.roads) if c.roads else None
    res_g = c.res_pts + c.res_areas; res_t = STRtree(res_g) if res_g else None
    pts_t = STRtree(c.res_pts) if c.res_pts else None
    excl_t = STRtree(c.excl) if c.excl else None
    ok_t = STRtree(c.under_ok) if c.under_ok else None
    bad_t = STRtree(c.under_bad) if c.under_bad else None

    def res_dist(p):
        if not res_t: return 400
        i, d = res_t.query_nearest(p, max_distance=400, return_distance=True)
        return float(d[0]) if len(i) else 400

    def inside(tree, geoms, p): return bool(tree) and any(geoms[i].contains(p) for i in tree.query(p))

    def road(geom):
        if not road_t: return "", None, geom.centroid
        i, d = road_t.query_nearest(geom, max_distance=ROAD_SEARCH, return_distance=True)
        if not len(i): return "", None, geom.centroid
        j = int(i[0]); entry = nearest_points(geom, c.roads[j])[0]
        return c.road_kind[j], float(d[0]), entry

    out = []
    for g, oid, kind, name in c.open:
        A = g.area
        if A < MIN_AREA or g.buffer(-2.5).is_empty: continue
        p = g.representative_point()
        if inside(excl_t, c.excl, p): continue
        rk, rd, entry = road(g)
        res = res_dist(entry)
        if res < MIN_RES: continue
        score = math.log10(min(A, 20000)) + 0.5 * min(res, 400) / 400 + (ROAD_BONUS.get(rk, 0) if rd is not None and rd <= 25 else 0)
        out.append((oid, kind, p, A, rk, rd, res, score, name, entry))
    for g, oid, name in c.bridges:
        p = g.interpolate(0.5, normalized=True)
        if inside(excl_t, c.excl, p): continue
        ok, bad = inside(ok_t, c.under_ok, p), inside(bad_t, c.under_bad, p)
        if bad and not ok: continue
        res = res_dist(p)
        if res < MIN_RES: continue
        rk, rd, entry = road(p.buffer(40))
        score = 3 + (1 if ok else 0) - (1.5 if bad else 0) + 0.5 * min(res, 400) / 400 + min(g.length, 300) / 300
        out.append((oid, "bridge", p, None, rk, rd, res, score, name, entry))
    for p, oid, name in c.aband:
        if inside(excl_t, c.excl, p): continue
        res = res_dist(p)
        if res < MIN_RES: continue
        crowd = len(pts_t.query(p.buffer(250))) if pts_t else 0
        rk, rd, entry = road(p.buffer(30))
        score = 3 + (1 - min(crowd, 50) / 50) + 0.5 * min(res, 400) / 400
        out.append((oid, "abandoned", p, None, rk, rd, res, score, name, entry))
    print(f"후보 {len(out)}곳 ({time.time() - t0:.0f}s)", flush=True)
    return out


def write(out, folder):
    tiles = {}
    for oid, kind, p, A, rk, rd, res, score, name, entry in out:
        lo, la = to_ll(p.x, p.y); elo, ela = to_ll(entry.x, entry.y)
        key = f"t_{math.floor(la * 10)}_{math.floor(lo * 10)}"
        tiles.setdefault(key, []).append([oid, kind, round(la, 6), round(lo, 6), round(A) if A else 0, rk,
                                          round(rd, 1) if rd is not None else -1, round(min(res, 400)), round(score, 3), name,
                                          round(ela, 6), round(elo, 6)])
    os.makedirs(os.path.join(folder, "tiles"), exist_ok=True)
    for k, v in tiles.items():
        with open(os.path.join(folder, "tiles", k + ".json"), "w", encoding="utf-8") as f:
            json.dump(v, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(folder, "tiles", "index.json"), "w", encoding="utf-8") as f:
        json.dump({"built": dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).isoformat(timespec="minutes"),
                   "source": "OpenStreetMap (Geofabrik south-korea)", "count": len(out), "tiles": sorted(tiles)}, f, ensure_ascii=False)
    print(f"조각 {len(tiles)}개 저장", flush=True)


if __name__ == "__main__":
    if len(sys.argv) < 3: print(__doc__); sys.exit(1)
    write(build(sys.argv[1]), sys.argv[2])
