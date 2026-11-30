#!/usr/bin/env python3
"""전국 후보 장소를 미리 뽑아 지역 조각(타일) 파일로 만든다. scout/SPEC.md B3 기준.

사이트 탐험 탭은 이 조각들을 받아 사용자의 조건(종류·반경·면적·주거지 거리·차 진입)으로 그 자리에서 거른다.
GitHub Actions(.github/workflows/tiles.yml)가 일주일에 한 번 돌려 `tiles` 브랜치에 올린다.

  python3 scout/build_tiles.py <지도.osm.pbf 또는 .osm> <출력 폴더>

조각: 위도·경도 0.1도 칸마다 tiles/t_<위도*10>_<경도*10>.json, 목록은 tiles/index.json
항목: [id, kind, lat, lon, area_m2, road, road_dist_m, near_res_m, score, name, road_lat, road_lon, near_flags, bld_500m, life_500m]
  - near_flags: 300m 안 주변 환경 비트 (1 공사장, 2 논밭, 4 산·숲, 8 물가, 16 항구, 32 국립공원·보호구역)
  - bld_500m: 500m 안 쓰이는 건물 수 (폐건물·공사 중 제외, 모르면 -1)
  - life_500m: 500m 안 생활시설 수 (가게·식당·학교·병원·사무실·숙소 등)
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

OPEN_LANDUSE = {"brownfield", "greenfield", "grass", "meadow", "quarry", "landfill", "construction"}
OPEN_NATURAL = {"sand", "shingle", "bare_rock", "grassland", "scree", "heath", "scrub"}
# 주변 환경 꼬리표 (후보에서 300m 안에 있으면 켜짐): 1 공사장, 2 논밭·과수원, 4 산·숲, 8 물가, 16 항구, 32 국립공원·보호구역
NEAR_R = 300
BLD_R = 500
ROADS = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service", "track",
         "living_street", "road", "primary_link", "secondary_link", "tertiary_link"}
ROAD_BONUS = {"track": 0.4, "unclassified": 0.3, "service": 0.2}
RES_BUILDINGS = {"house", "apartments", "residential", "detached", "terrace", "dormitory", "semidetached_house", "bungalow"}
EXCL_LANDUSE = {"military", "cemetery", "religious", "commercial", "retail", "education"}
EXCL_AMENITY = {"school", "grave_yard", "place_of_worship", "university", "college", "kindergarten"}
# 다리 밑에 땅이 있다고 볼 수 있는 곳 (둔치 풀밭, 공터, 논밭, 숲 등)
UNDER_OK = {"brownfield", "industrial", "railway", "grass", "meadow", "greenfield", "construction", "farmland",
            "recreation_ground", "village_green", "forest", "orchard", "farmyard", "paddy"}
UNDER_OK_NAT = {"grassland", "scrub", "heath", "sand", "shingle", "bare_rock", "scree", "wood"}
UNDER_OK_LEISURE = {"park", "nature_reserve"}
UNDER_BAD = {"residential", "commercial", "retail", "reservoir", "basin"}
UNDER_BAD_NAT = {"water", "wetland", "bay", "strait"}
BRIDGE_STEP = 10    # 다리를 이 간격(m)으로 짚어 보며 밑을 확인
BRIDGE_LAND = 2     # 밑이 땅인 지점이 이 개수 이상인 다리만
MIN_AREA = 100      # 이보다 작은 땅은 아예 빼서 파일을 가볍게
MIN_RES = 30        # 주거지에 이 정도로 붙어 있는 곳은 뺀다
ROAD_SEARCH = 100   # 진입 도로는 이 거리까지 재 둔다

to_m = Transformer.from_crs("EPSG:4326", "EPSG:5179", always_xy=True).transform
to_ll = Transformer.from_crs("EPSG:5179", "EPSG:4326", always_xy=True).transform
wkbf = osmium.geom.WKBFactory()


STREET_BITS = {"parking", "bench", "waste_basket", "bicycle_parking", "toilets", "recycling", "vending_machine", "telephone",
               "post_box", "fountain", "shelter", "waste_disposal", "parking_entrance", "charging_station", "drinking_water", "atm"}


def live_bld(t):
    b = t.get("building")
    return b is not None and b not in ("no", "ruins", "construction", "collapsed", "abandoned") and not abandoned(t)


def life(t):
    """사람이 드나드는 생활시설인가 (가게, 식당, 학교, 병원, 사무실, 숙소 등). 길거리 시설물은 뺀다."""
    if abandoned(t): return False
    am = t.get("amenity")
    return bool(t.get("shop") or t.get("office") or t.get("tourism") in ("hotel", "motel", "guest_house", "hostel", "camp_site")
                or (am and am not in STREET_BITS))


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
        self.ctx = {1: [], 2: [], 4: [], 8: [], 16: [], 32: []}   # 주변 환경
        self.bld_ll = []                           # 쓰이는 건물의 한 점 (경도, 위도) — 폐건물·공사 중은 뺀다
        self.life_ll = []                          # 생활시설(가게·식당·학교·병원 등)의 한 점

    @staticmethod
    def g(f):
        try: return transform(to_m, wkb.loads(f(), hex=True))
        except Exception: return None

    def way(self, w):
        t = w.tags; hw, br, rw = t.get("highway"), t.get("bridge"), t.get("railway")
        if len(w.nodes) and (live_bld(t) or life(t)):
            try:
                loc = w.nodes[0].location
                if live_bld(t): self.bld_ll.append((loc.lon, loc.lat))
                if life(t): self.life_ll.append((loc.lon, loc.lat))
            except Exception: pass
        if t.get("natural") == "coastline" or t.get("waterway") in ("river", "stream", "canal"):
            g = self.g(lambda: wkbf.create_linestring(w))
            if g is not None: self.ctx[8].append(g)
        if t.get("man_made") in ("pier", "breakwater", "quay") and not w.is_closed():
            g = self.g(lambda: wkbf.create_linestring(w))
            if g is not None: self.ctx[16].append(g)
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
        if live_bld(t): self.bld_ll.append((n.location.lon, n.location.lat))
        if life(t): self.life_ll.append((n.location.lon, n.location.lat))
        if abandoned(t): self.aband.append((transform(to_m, Point(n.location.lon, n.location.lat)), f"osm:node/{n.id}", t.get("name", "")))

    def area(self, a):
        t = a.tags; lu, nat, am = t.get("landuse"), t.get("natural"), t.get("amenity")
        resb = t.get("building") in RES_BUILDINGS; ab = abandoned(t)
        prot = t.get("boundary") in ("national_park", "protected_area") or t.get("leisure") == "nature_reserve"
        port = lu == "port" or t.get("industrial") == "port" or t.get("harbour") not in (None, "no") or t.get("leisure") == "marina" or t.get("man_made") in ("pier", "breakwater", "quay")
        ctxk = 16 if port else 1 if lu == "construction" else 2 if lu in ("farmland", "orchard", "paddy", "farmyard") else 4 if (lu == "forest" or nat == "wood") else 8 if (nat == "water" or t.get("waterway") == "riverbank") else 0
        under_ok = lu in UNDER_OK or nat in UNDER_OK_NAT or t.get("leisure") in UNDER_OK_LEISURE
        under_bad = lu in UNDER_BAD or nat in UNDER_BAD_NAT or t.get("waterway") in ("riverbank", "dock") or t.get("water") is not None
        if not (resb or ab or prot or ctxk or under_ok or under_bad or lu in OPEN_LANDUSE | EXCL_LANDUSE or nat in OPEN_NATURAL
                or am in EXCL_AMENITY | {"parking"}): return
        g = self.g(lambda: wkbf.create_multipolygon(a))
        if g is None or g.is_empty: return
        oid = f"osm:{'way' if a.from_way() else 'relation'}/{a.orig_id()}"
        if resb: self.res_pts.append(g.centroid)
        if lu == "residential": self.res_areas.append(g)
        if lu in EXCL_LANDUSE or am in EXCL_AMENITY: self.excl.append(g)
        if prot: self.ctx[32].append(g)
        if ctxk: self.ctx[ctxk].append(g)
        if under_bad: self.under_bad.append(g)
        elif under_ok: self.under_ok.append(g)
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
    ctx_t = {k: STRtree(v) for k, v in c.ctx.items() if v}
    import numpy as np
    from scipy.spatial import cKDTree
    def kd(pts):
        if not pts: return None
        ll = np.array(pts); x, y = to_m(ll[:, 0], ll[:, 1]); return cKDTree(np.column_stack([x, y]))
    bld_t, life_t = kd(c.bld_ll), kd(c.life_ll)
    print(f"주변 환경: 공사장 {len(c.ctx[1])} 논밭 {len(c.ctx[2])} 숲 {len(c.ctx[4])} 물 {len(c.ctx[8])} 항구 {len(c.ctx[16])} 보호구역 {len(c.ctx[32])} · 건물 {len(c.bld_ll)} 생활시설 {len(c.life_ll)}", flush=True)

    def near(p):
        b = p.buffer(NEAR_R); f = 0
        for k, tr in ctx_t.items():
            if len(tr.query(b, predicate="intersects")): f |= k
        return f

    def blds(p): return int(len(bld_t.query_ball_point([p.x, p.y], BLD_R))) if bld_t is not None else -1
    def lifes(p): return int(len(life_t.query_ball_point([p.x, p.y], BLD_R))) if life_t is not None else 0
    def quiet(nb, nl):  # 주변이 조용할수록 큰 점수 (생활시설이 가장 중요)
        return (1.5 * (1 - min(nl, 20) / 20)) + (0.8 * (1 - min(nb, 150) / 150) if nb >= 0 else 0)

    def res_dist(p):
        if not res_t: return 400
        i, d = res_t.query_nearest(p, max_distance=400, return_distance=True)
        return float(d[0]) if len(i) else 400

    def inside(tree, geoms, p): return bool(tree) and any(geoms[i].contains(p) for i in tree.query(p))

    def smallest(tree, geoms, p):
        if not tree: return None
        a = [geoms[i].area for i in tree.query(p) if geoms[i].contains(p)]
        return min(a) if a else None

    def under_land(q):
        # 밑이 땅인 지점: 땅(풀밭·공터·논밭 등) 안에 있고, 겹치는 물·주거지가 있으면 더 좁은(구체적인) 쪽을 따른다
        ok = smallest(ok_t, c.under_ok, q)
        if ok is None: return False
        bad = smallest(bad_t, c.under_bad, q)
        return bad is None or ok < bad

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
        nb, nl = blds(p), lifes(p)
        score = 0.6 * math.log10(min(A, 20000)) + 0.5 * min(res, 400) / 400 + (ROAD_BONUS.get(rk, 0) if rd is not None and rd <= 25 else 0) + quiet(nb, nl)
        out.append((oid, kind, p, A, rk, rd, res, score, name, entry, near(p), nb, nl))
    for g, oid, name in c.bridges:
        # 다리 위가 아니라 다리 밑에 땅이 있는 곳만: 다리를 따라 짚어 가며 밑이 물·주거지가 아닌 땅인지 본다
        L = g.length
        ds = list(range(int(L * 0.1), int(L * 0.9) + 1, BRIDGE_STEP)) or [int(L / 2)]
        land = [q for q in (g.interpolate(d) for d in ds) if under_land(q)]
        if len(land) < min(BRIDGE_LAND, len(ds)): continue
        p = land[len(land) // 2]
        if inside(excl_t, c.excl, p): continue
        res = res_dist(p)
        if res < MIN_RES: continue
        rk, rd, entry = road(p.buffer(40))
        nb, nl = blds(p), lifes(p)
        span = len(land) * BRIDGE_STEP
        score = 2.5 + 0.5 * min(res, 400) / 400 + min(span, 200) / 200 + quiet(nb, nl)
        out.append((oid, "bridge", p, None, rk, rd, res, score, name, entry, near(p), nb, nl))
    for p, oid, name in c.aband:
        if inside(excl_t, c.excl, p): continue
        res = res_dist(p)
        if res < MIN_RES: continue
        crowd = len(pts_t.query(p.buffer(250))) if pts_t else 0
        rk, rd, entry = road(p.buffer(30))
        nb, nl = blds(p), lifes(p)
        score = 2.5 + (1 - min(crowd, 50) / 50) + 0.5 * min(res, 400) / 400 + quiet(nb, nl)
        out.append((oid, "abandoned", p, None, rk, rd, res, score, name, entry, near(p), nb, nl))
    print(f"후보 {len(out)}곳 ({time.time() - t0:.0f}s)", flush=True)
    return out


def write(out, folder):
    tiles = {}
    for oid, kind, p, A, rk, rd, res, score, name, entry, nf, nb, nl in out:
        lo, la = to_ll(p.x, p.y); elo, ela = to_ll(entry.x, entry.y)
        key = f"t_{math.floor(la * 10)}_{math.floor(lo * 10)}"
        tiles.setdefault(key, []).append([oid, kind, round(la, 6), round(lo, 6), round(A) if A else 0, rk,
                                          round(rd, 1) if rd is not None else -1, round(min(res, 400)), round(score, 3), name,
                                          round(ela, 6), round(elo, 6), nf, nb, nl])
    os.makedirs(os.path.join(folder, "tiles"), exist_ok=True)
    for k, v in tiles.items():
        with open(os.path.join(folder, "tiles", k + ".json"), "w", encoding="utf-8") as f:
            json.dump(v, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(folder, "tiles", "index.json"), "w", encoding="utf-8") as f:
        json.dump({"built": dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).isoformat(timespec="minutes"),
                   "source": "OpenStreetMap (Geofabrik south-korea)", "count": len(out), "cols": 15, "near": {"1": "공사장", "2": "논밭", "4": "산·숲", "8": "물가", "16": "항구", "32": "국립공원·보호구역"}, "tiles": sorted(tiles)}, f, ensure_ascii=False)
    print(f"조각 {len(tiles)}개 저장", flush=True)


if __name__ == "__main__":
    if len(sys.argv) < 3: print(__doc__); sys.exit(1)
    write(build(sys.argv[1]), sys.argv[2])
