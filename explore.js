// 탐사 탭: 탐색 요청(조건 입력) → 외부 에이전트가 찾아서 보냄 → 레이더·지도에 표시
// app.js가 window.DA = { S, toast, esc, fmt, login } 를 넘겨 줍니다.
const D = () => window.DA;
const $ = (s) => document.querySelector(s);
const KINDS = { bridge: "다리 밑", abandoned: "폐시설", open: "나대지·공터" };
const OPEN_KINDS = ["brownfield", "greenfield", "grass", "meadow", "quarry", "landfill", "sand", "shingle", "grassland", "bare_rock", "scree", "parking", "construction", "heath", "scrub"];
const NEAR = [[1, "공사장"], [2, "논밭·시골"], [4, "산·숲"], [8, "물가"], [16, "항구"], [32, "국립공원·보호구역"]];
const nearText = (f) => NEAR.filter(([b]) => f & b).map(([, t]) => t).join(" · ");
const kindGroup = (k) => k === "bridge" ? "bridge" : k === "abandoned" ? "abandoned" : "open";
const GLYPH = { bridge: "▲", abandoned: "■", open: "●" };
const STATUSES = ["후보", "답사예정", "답사함", "거점확정", "탈락"];
const REQUIRED = ["id", "kind", "lat", "lon", "finder", "found_at", "status"];
const HUMAN = ["status", "notes", "public_title", "public_story"];
const enc = (id) => String(id).replace(/\//g, "_");

const X = { visited: new Set((() => { try { return JSON.parse(localStorage.getItem("da-visited") || "[]"); } catch { return []; } })()), reported: new Set((() => { try { return JSON.parse(localStorage.getItem("da-reported") || "[]"); } catch { return []; } })()),
  spots: [], reqs: [], center: null, centerLabel: "", radiusKm: 3, filter: { kinds: new Set(["bridge", "abandoned", "open"]), status: "열린 곳", minArea: 0, scope: "전체" }, mine: [], shared: [], results: [], index: null, tiles: new Map(),
  sel: null, sound: false, map: null, layer: null, unsubs: [], started: false, adminOn: false, token: null
};

/* ───── 거리·방위 ───── */
const R = 6371000, rad = (d) => d * Math.PI / 180;
function dist(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
const km = (m) => m >= 1000 ? (m / 1000).toFixed(1) + "km" : Math.round(m) + "m";

/* ───── 걸러진 장소 ───── */
function visible() {
  const f = X.filter;
  const uid = D().S.user?.uid;
  return X.spots.filter((s) => f.kinds.has(kindGroup(s.kind))
    && (f.scope === "전체" || (f.scope === "내 탐색" ? s.owner === uid : s.shared))
    && (f.status === "전체" || (f.status === "열린 곳" ? s.status !== "탈락" : s.status === f.status))
    && (!f.minArea || (s.area_m2 || 0) >= f.minArea));
}

/* ───── 레이더 ───── */
let blips = [], lastAng = 0, t0 = performance.now(), audio = null;
function beep(freq = 1320, len = 0.06, vol = 0.08) {
  if (!X.sound) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = "square"; o.frequency.value = freq; g.gain.value = vol;
    o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + len);
  } catch {}
}
function drawRadar() {
  const svg = $("#radarSvg"); if (!svg) return;
  const S = 400, C = S / 2, Rr = 160;
  const list = X.center ? visible().map((s) => ({ s, d: dist(X.center, s), b: bearing(X.center, s) })).filter((o) => o.d <= X.radiusKm * 1000) : [];
  blips = list;
  const cy = C + 6, G = "#5F9B45";
  let g = `<defs><linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${G}" stop-opacity="0"/><stop offset="1" stop-color="${G}" stop-opacity=".38"/></linearGradient></defs>`;
  g += `<circle cx="${C}" cy="${cy}" r="${Rr + 10}" fill="rgba(5,6,6,.62)"/>`;
  for (let k = 1; k <= 4; k++) {
    const r = Rr * k / 4;
    g += `<circle cx="${C}" cy="${cy}" r="${r}" fill="none" stroke="rgba(238,236,230,${k === 4 ? .32 : .16})" stroke-width="1"/>`;
    g += `<text x="${C + 4}" y="${cy - r + 14}" fill="#8f8c84" font-size="11">${km(X.radiusKm * 1000 * k / 4)}</text>`;
  }
  g += `<line x1="${C}" y1="${cy - Rr}" x2="${C}" y2="${cy + Rr}" stroke="rgba(238,236,230,.1)"/><line x1="${C - Rr}" y1="${cy}" x2="${C + Rr}" y2="${cy}" stroke="rgba(238,236,230,.1)"/>`;
  g += `<text x="${C}" y="${cy - Rr - 16}" fill="#EEECE6" font-size="13" text-anchor="middle" font-family="Barlow Condensed,sans-serif" letter-spacing="2">N</text>`;
  g += `<g id="sweepArm"><path d="M${C},${cy} L${C},${cy - Rr} A${Rr},${Rr} 0 0,1 ${C + Rr * Math.sin(rad(40))},${cy - Rr * Math.cos(rad(40))} Z" fill="url(#sweep)" transform="rotate(-40 ${C} ${cy})"/><line x1="${C}" y1="${cy}" x2="${C}" y2="${cy - Rr}" stroke="${G}" stroke-width="2"/></g>`;
  for (const o of list) {
    const r = Rr * o.d / (X.radiusKm * 1000), x = C + r * Math.sin(rad(o.b)), y = cy - r * Math.cos(rad(o.b)), grp = kindGroup(o.s.kind);
    const col = X.sel === o.s._doc || o.s.status === "거점확정" ? "#5F9B45" : "#EEECE6";
    g += `<g class="blip" data-id="${D().esc(o.s._doc)}" tabindex="0" role="button" aria-label="${D().esc(o.s.name || KINDS[grp])} ${km(o.d)}" style="cursor:pointer">
      <circle cx="${x}" cy="${y}" r="16" fill="transparent"${X.sel === o.s._doc ? ' stroke="#5F9B45" stroke-width="2"' : ""}/><text class="bl" x="${x}" y="${y + 6}" fill="${col}" font-size="${X.sel === o.s._doc ? 22 : 17}" text-anchor="middle" opacity=".35">${GLYPH[grp]}</text></g>`;
  }
  g += `<circle cx="${C}" cy="${cy}" r="5" fill="#EEECE6"/><text x="${C}" y="${cy + 22}" fill="#B9B6AD" font-size="12" text-anchor="middle">나</text>`;
  svg.innerHTML = g;
  svg.querySelectorAll(".blip").forEach((b) => {
    const pick = () => openCard(b.dataset.id);
    b.addEventListener("click", pick);
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
  });
  const near = list.slice().sort((a, b) => a.d - b.d)[0];
  $("#radarRead").textContent = !X.center ? "중심을 고르면 레이더가 돕니다." :
    `${X.centerLabel} · 반경 ${X.radiusKm}km · 블립 ${list.length}개${near ? ` · 가장 가까운 곳 ${km(near.d)}` : ""}`;
}
function spin(now) {
  const svg = $("#radarSvg");
  if (svg && !$("#v-explore").classList.contains("on")) return requestAnimationFrame(spin);
  const period = 3600, ang = ((now - t0) % period) / period * 360;
  const arm = document.getElementById("sweepArm");
  if (arm) arm.setAttribute("transform", `rotate(${ang} 200 206)`);
  if (ang < lastAng) beep(660, 0.03, 0.03);
  svg?.querySelectorAll(".blip").forEach((el, i) => {
    const o = blips[i]; if (!o) return;
    const crossed = lastAng <= ang ? (o.b > lastAng && o.b <= ang) : (o.b > lastAng || o.b <= ang);
    const t = el.querySelector(".bl");
    if (crossed) { t.setAttribute("opacity", "1"); el.dataset.lit = now; beep(o.d < X.radiusKm * 333 ? 1760 : 1320); }
    else if (el.dataset.lit && now - el.dataset.lit > 1600) t.setAttribute("opacity", ".35");
  });
  lastAng = ang;
  requestAnimationFrame(spin);
}

/* ───── 지도 ───── */
function ensureMap() {
  if (X.map || !window.L) return;
  X.map = L.map("exMap", { zoomControl: true, attributionControl: true }).setView([37.55, 126.98], 10);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(X.map);
  X.layer = L.layerGroup().addTo(X.map);
  X.sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "© Esri" });
  X.ring = null;
}
function drawMap() {
  ensureMap(); if (!X.map) return;
  X.layer.clearLayers();
  for (const s of visible()) {
    const grp = kindGroup(s.kind);
    const icon = L.divIcon({ className: "pin", html: `<span class="pin-g${s.status === "거점확정" ? " pin-on" : ""}">${GLYPH[grp]}</span>`, iconSize: [22, 22], iconAnchor: [11, 11] });
    L.marker([s.lat, s.lon], { icon, title: s.name || KINDS[grp] }).on("click", () => openCard(s._doc)).addTo(X.layer);
  }
  if (X.ring) { X.ring.remove(); X.ring = null; }
  if (X.center) X.ring = L.circle([X.center.lat, X.center.lon], { radius: X.radiusKm * 1000, color: "#5F9B45", weight: 1, fill: false, dashArray: "6 6" }).addTo(X.map);
  renderMapList();
}

/* ───── 위성사진 (Esri, z18 3×3) ───── */
function satHTML(lat, lon) {
  const z = 18, n = 2 ** z, fx = (lon + 180) / 360 * n, la = rad(lat);
  const fy = (1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n;
  const tx = Math.floor(fx), ty = Math.floor(fy), px = (fx - tx + 1) / 3 * 100, py = (fy - ty + 1) / 3 * 100;
  let imgs = "";
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
    imgs += `<img alt="" loading="lazy" src="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty + dy}/${tx + dx}">`;
  return `<div class="sat">${imgs}<span class="sat-ring" style="left:${px}%;top:${py}%"></span></div><div class="note">위성사진 © Esri, Maxar, Earthstar Geographics</div>`;
}

/* ───── 장소 카드 ───── */
function openCard(docId) {
  X.sel = docId; drawRadar(); renderMapList();
  const s = X.spots.find((x) => x._doc === docId), box = $("#spotCard"), { esc } = D();
  if (!s) { box.innerHTML = ""; return; }
  const grp = kindGroup(s.kind), name = s.name || s.public_title || `${KINDS[grp]} · ${s.region || ""}`.trim();
  const d = X.center ? km(dist(X.center, s)) : "";
  const kakao = `https://map.kakao.com/link/map/${encodeURIComponent(name || "후보")},${s.lat},${s.lon}`;
  const rv = s.rv_url || `https://map.kakao.com/link/roadview/${s.road_lat ?? s.lat},${s.road_lon ?? s.lon}`;
  const rvImgs = (s.img_rv || []).filter((u) => /^data:image\//.test(u)).map((u) => `<img alt="로드뷰" src="${esc(u)}" style="width:100%;margin-top:6px">`).join("");
  const sid = String(s.id), seen = X.visited.has(sid), sent = X.reported.has(sid);
  const kv = (k, v) => v === "" || v == null ? "" : `<div class="kv"><span>${k}</span><span>${esc(v)}</span></div>`;
  const nr = s.near_res_bld_m;
  box.innerHTML = `<p class="eb3">${esc(s.status)}${s.region ? " · " + esc(s.region) : ""}</p><h2>${GLYPH[grp]} ${esc(name)}</h2>
    ${kv("종류", KINDS[grp])}
    ${kv("가장 가까운 집", nr == null ? "" : nr >= 9999 ? "반경 안에 없음" : km(nr))}
    ${kv("500m 안 생활시설", s.life_500m >= 0 ? s.life_500m + "곳" : "")}
    ${kv("차량 진입", s.road ? `가능 · ${s.road}${s.road_dist_m != null ? " " + Math.round(s.road_dist_m) + "m" : ""}` : "확인 안 됨")}
    ${kv("주변", s.near_flags ? nearText(s.near_flags) : "")}
    ${kv("중심에서", d || "")}
    <div class="acts"><a class="btn" id="spVisit" href="${esc(rv)}" target="_blank" rel="noopener">${seen ? "답사함 ✓" : "로드뷰로 답사"}</a><button class="btn p" id="spRepOpen" type="button"${sent ? " hidden" : ""}>이 장소 제보하기</button></div>
    <div class="row" id="spRepRow" hidden><input id="spRepMemo" maxlength="300" placeholder="왜 좋은지 한 줄 (예: 진입로 넓고 주변에 집 없음)" style="flex:1"><button class="btn p sm" id="spRep" type="button">보내기</button></div>
    <p class="note" id="spRepDone"${sent ? "" : " hidden"}>제보했습니다. 관리자가 원탁 제보함에서 확인합니다.</p>
    <p class="note" style="margin:6px 0 0">제보한 장소에서만 벙커 물건이 발견됩니다.</p>
    <details class="satlink"><summary><span class="sig"><i></i><i></i><i></i><i></i></span><span class="st"><b class="off">위성 연결 · 자세히 보기</b><b class="on">위성 연결됨</b><small>위성사진 · 저장 · 답사 기록</small></span><span class="sv">▼</span></summary>
    ${satHTML(s.lat, s.lon)}${rvImgs}
    ${kv("면적", s.area_m2 ? Math.round(s.area_m2).toLocaleString() + "㎡" : "")}${kv("500m 안 쓰이는 건물", s.bld_500m >= 0 ? s.bld_500m + "채" : "")}${kv("점수", s.score ?? "")}${kv("찾은 사람", (s.finders || [s.finder]).filter(Boolean).join(", "))}
    <div class="row"><a class="btn sm" href="${esc(kakao)}" target="_blank" rel="noopener">카카오맵</a></div>
    <p class="note">사유지·공공부지일 수 있습니다. 들어가기 전에 출입 허가를 꼭 확인하십시오.</p>
    ${s.temp ? `<div class="row"><button class="btn" id="spSave" type="button">내 목록에 저장</button><span class="note">저장하면 상태를 바꾸고 답사 기록을 남기고 대원들과 공유할 수 있습니다.</span></div>` : ""}
    <div class="row"${s.temp ? " hidden" : ""}>${s.owner === D().S.user?.uid ? `<button class="btn sm" id="spShare" type="button">${s.shared ? "공유 끄기 (나만 보기)" : "대원들과 공유"}</button>` : ""}<span class="note">${s.shared ? `대원들과 공유됨 · ${esc(s.ownerName || "")}` : "나만 보는 탐사 결과"}</span></div>
    <div${s.temp ? " hidden" : ""}><label class="note" for="spStatus">상태</label>
    <select id="spStatus" style="width:100%;padding:8px">${STATUSES.map((x) => `<option${x === s.status ? " selected" : ""}>${x}</option>`).join("")}</select>
    <h3 style="margin-top:14px">답사 기록</h3>
    <ul class="users">${(s.notes || []).map((n) => `<li style="display:block">${esc(typeof n === "string" ? n : n.text)}<br><span class="note">${esc(n.by || "")} ${esc(n.at || "")}</span></li>`).join("") || `<li class="note">아직 기록이 없습니다.</li>`}</ul>
    <div class="row"><input id="spNote" placeholder="예) 11/30 답사, 진입로 비포장, 울타리 없음" style="flex:1;padding:8px"><button class="btn sm" id="spNoteBtn" type="button">남기기</button></div></div>
    </details>`;
  if (s.temp) {
    $("#spSave").onclick = async () => {
      const u = D().S.user, { _doc, temp, finders, ...sp } = s;
      if (!u) return D().toast("저장은 메인 메뉴의 프로필에서 구글로 등록한 뒤에 할 수 있습니다.");
      try { await mergeSpots([{ ...sp, finder: (D().S.profile?.nick || u.displayName || u.email), found_by: "탐사 탭 탐색" }]); D().toast("내 목록에 저장했습니다."); }
      catch (e) { D().toast("저장 실패: " + (e.code || e.message)); }
    };
  }
  const ref = () => D().S.fb.doc(D().S.fb.db, "spots", s._doc);
  const sh = s.temp ? null : $("#spShare");
  if (sh) sh.onclick = () => { const on = !s.shared; D().S.fb.updateDoc(ref(), { shared: on }).then(() => { D().toast(on ? "대원들과 공유했습니다." : "나만 보도록 바꿨습니다."); }, (er) => D().toast("실패: " + er.code)); };
  if (!s.temp) $("#spStatus").onchange = (e) => D().S.fb.updateDoc(ref(), { status: e.target.value }).then(() => D().toast("상태를 바꿨습니다."), (er) => D().toast("실패: " + er.code));
  if (!s.temp) $("#spNoteBtn").onclick = () => {
    const t = $("#spNote").value.trim(); if (!t) return;
    const u = D().S.user;
    D().S.fb.updateDoc(ref(), { notes: D().S.fb.arrayUnion({ text: t, by: (D().S.profile?.nick || u.displayName || u.email), at: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ") }) })
      .then(() => D().toast("기록을 남겼습니다."), (er) => D().toast("실패: " + er.code));
  };
  // 답사(로드뷰 확인) → 제보(관리자에게 발송)
  $("#spRepOpen").addEventListener("click", () => {
    if (!X.visited.has(sid)) return D().toast("먼저 '로드뷰로 답사'로 직접 확인하십시오. 답사한 곳만 제보할 수 있습니다.");
    $("#spRepRow").hidden = false; $("#spRepMemo").focus();
  });
  $("#spVisit").addEventListener("click", () => {
    X.visited.add(sid); try { localStorage.setItem("da-visited", JSON.stringify([...X.visited].slice(-300))); } catch {}
    $("#spVisit").textContent = "답사함 ✓";
  });
  $("#spRep").onclick = async () => {
    const { S } = D(), u = S.user; if (!u) return D().toast("제보는 메인 메뉴의 프로필에서 구글로 등록한 뒤에 할 수 있습니다.");
    const memo = $("#spRepMemo").value.trim();
    const spot = Object.fromEntries(Object.entries({ id: sid, kind: s.kind, name: s.name || "", region: s.region || "", lat: s.lat, lon: s.lon, area_m2: s.area_m2 ?? null, road: s.road || "", road_dist_m: s.road_dist_m ?? null, near_res_m: s.near_res_bld_m ?? null, score: s.score ?? null }).filter(([, v]) => v !== undefined));
    $("#spRep").disabled = true;
    try {
      await S.fb.addDoc(S.fb.collection(S.fb.db, "reports"), { uid: u.uid, name: S.profile?.nick || u.displayName || "", spot, memo, status: "새 제보", at: S.fb.serverTimestamp() });
      X.reported.add(sid); try { localStorage.setItem("da-reported", JSON.stringify([...X.reported].slice(-300))); } catch {}
      $("#spRepRow").hidden = true; $("#spRepOpen").hidden = true; $("#spRepDone").hidden = false; D().toast("관리자에게 제보했습니다.");
      D().bunker?.onFind(s, "report");
    } catch (er) { $("#spRep").disabled = false; D().toast("제보 실패: " + (er.code || er.message)); }
  };
  D().bunker?.cardExtra(s, box);
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

/* ───── 검사와 합치기 ───── */
function check(sp) {
  if (!sp || typeof sp !== "object") return "항목이 객체가 아님";
  for (const k of REQUIRED) if (sp[k] === undefined || sp[k] === "") return `필수 칸 없음: ${k}`;
  if (typeof sp.lat !== "number" || typeof sp.lon !== "number" || sp.lat < 32 || sp.lat > 39.5 || sp.lon < 124 || sp.lon > 132.5) return "좌표가 한국 범위를 벗어남";
  if (!["bridge", "abandoned", ...OPEN_KINDS].includes(sp.kind)) return `알 수 없는 kind: ${sp.kind}`;
  if (!STATUSES.includes(sp.status)) return `알 수 없는 status: ${sp.status}`;
  return "";
}
async function mergeSpots(items, shared = false, onStep) {
  const { db, doc, getDoc, setDoc, updateDoc, arrayUnion } = D().S.fb, u = D().S.user;
  let added = 0, updated = 0, done = 0;
  const one = async (sp) => {
    const ref = doc(db, "spots", `${u.uid}_${enc(sp.id)}`), cur = await getDoc(ref);
    const machine = Object.fromEntries(Object.entries(sp).filter(([k]) => !HUMAN.includes(k) && !["finder", "token", "owner", "shared"].includes(k)));
    // 사진은 가볍게: 위성사진 경로는 버리고(사이트가 좌표로 그림), 로드뷰는 작은 data URI만 남긴다
    delete machine.img_sat;
    machine.img_rv = (Array.isArray(sp.img_rv) ? sp.img_rv : []).filter((u) => typeof u === "string" && u.startsWith("data:image/") && u.length < 250000).slice(0, 2);
    for (const [k, v] of Object.entries(machine)) if (v === undefined) delete machine[k];
    if (cur.exists()) { await updateDoc(ref, { ...machine, ...(shared ? { shared: true } : {}), finders: arrayUnion(sp.finder) }); updated++; }
    else { await setDoc(ref, { ...machine, owner: u.uid, ownerName: (D().S.profile?.nick || u.displayName || u.email), shared, status: sp.status || "후보", notes: Array.isArray(sp.notes) ? sp.notes : [], public_title: sp.public_title || "", public_story: sp.public_story || "", finders: [sp.finder] }); added++; }
    done++; onStep?.(done, items.length);
  };
  for (let i = 0; i < items.length; i += 10) await Promise.all(items.slice(i, i + 10).map(one));
  return { added, updated };
}
// 에이전트 결과를 너그럽게 읽는다: {spots:[...]}도 받고, 빠진 칸은 채웁니다
function normalize(raw) {
  let arr = raw;
  if (!Array.isArray(arr) && arr && typeof arr === "object") arr = arr.spots || arr.items || arr.results || Object.values(arr).find(Array.isArray);
  if (!Array.isArray(arr)) return null;
  const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) + "+09:00", me = D().S.profile?.nick || D().S.user?.displayName || "에이전트";
  return arr.map((x) => {
    if (!x || typeof x !== "object") return x;
    const sp = { ...x };
    sp.lat = typeof sp.lat === "string" ? parseFloat(sp.lat) : sp.lat; sp.lon = typeof sp.lon === "string" ? parseFloat(sp.lon) : (sp.lon ?? sp.lng);
    if (!sp.id && Number.isFinite(sp.lat)) sp.id = `geo:${sp.lat.toFixed(5)},${sp.lon.toFixed(5)}`;
    if (!sp.kind || !["bridge", "abandoned", ...OPEN_KINDS].includes(sp.kind)) sp.kind = sp.kind === "bridge" || sp.kind === "abandoned" ? sp.kind : "brownfield";
    if (!STATUSES.includes(sp.status)) sp.status = "후보";
    if (!sp.finder) sp.finder = me; if (!sp.found_at) sp.found_at = now;
    return sp;
  });
}
function agSay(t) { const el = $("#agMsg"); if (el) el.textContent = t; }
async function pullInbox(loud) {
  if (!X.adminOn || !X.token) return;
  const { db, collection, getDocs, deleteDoc } = D().S.fb;
  const q = await getDocs(collection(db, "spot_inbox", X.token, "items"));
  if (q.empty) { if (loud) { D().toast("아직 들어온 결과가 없습니다."); agSay("들어온 결과 없음. 에이전트가 지금 키로 보냈는지 확인하십시오. 결과를 파일로 받았다면 아래 '결과 파일 직접 올리기'를 쓰십시오."); } return; }
  const ok = [], bad = [];
  for (const d of q.docs) { const sp = d.data(), e = check(sp); (e ? bad : ok).push({ d, sp, e }); }
  agSay(`합치는 중… 0/${ok.length}`);
  const r = await mergeSpots(ok.map((x) => x.sp), true, (n, t) => agSay(`합치는 중… ${n}/${t}`));
  for (const x of [...ok, ...bad]) await deleteDoc(x.d.ref);
  agSay(`합침 끝: 새 장소 ${r.added}곳, 갱신 ${r.updated}곳${bad.length ? `, 형식 오류 ${bad.length}건` : ""}. 대원 모두에게 공유됐습니다.`);
  D().toast(`에이전트 결과 합침: 새 장소 ${r.added}곳, 갱신 ${r.updated}곳${bad.length ? `, 형식 오류로 버림 ${bad.length}건` : ""}`);
}

/* ───── 탐색 요청 ───── */
async function geocode(q) {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=kr&accept-language=ko&q=${encodeURIComponent(q)}`);
  const j = await r.json();
  return j[0] ? { lat: +j[0].lat, lon: +j[0].lon, label: j[0].display_name.split(",")[0] } : null;
}
function readReqForm() {
  const kinds = [...document.querySelectorAll("[name=rqKind]:checked")].map((c) => c.value);
  return {
    place: $("#rqPlace").value.trim(), radius_km: +$("#rqRadius").value || 3, kinds,
    min_area_m2: +$("#rqArea").value || 0, min_res_m: +$("#rqRes").value || 100, need_road: $("#rqRoad").checked, memo: $("#rqMemo").value.trim(),
    near: [...document.querySelectorAll("[name=rqNear]:checked")].map((c) => +c.value),
    max_life: $("#rqLife").value === "" ? null : +$("#rqLife").value, max_bld: $("#rqBld").value === "" ? null : +$("#rqBld").value
  };
}
const TILE_BASE = "https://raw.githubusercontent.com/junoshonen/Dopamine-apocalypse/tiles/tiles/";
async function tileIndex() {
  if (X.index) return X.index;
  const r = await fetch(TILE_BASE + "index.json", { cache: "no-cache" });
  if (!r.ok) throw new Error("아직 전국 후보 파일이 준비되지 않았습니다. 잠시 후 다시 해 보십시오.");
  X.index = await r.json(); X.index.set = new Set(X.index.tiles);
  $("#exBuilt").textContent = `전국 후보 ${X.index.count.toLocaleString()}곳 · ${X.index.built.slice(0, 10)} 기준 (매주 월요일 갱신)`;
  return X.index;
}
async function tile(key) {
  if (X.tiles.has(key)) return X.tiles.get(key);
  const r = await fetch(TILE_BASE + key + ".json");
  const rows = r.ok ? await r.json() : [];
  X.tiles.set(key, rows); return rows;
}
async function runSearch(f, c, label) {
  const idx = await tileIndex(), R = f.radius_km * 1000;
  const dLat = f.radius_km / 110.54, dLon = f.radius_km / (111.32 * Math.cos(rad(c.lat)));
  const keys = [];
  for (let a = Math.floor((c.lat - dLat) * 10); a <= Math.floor((c.lat + dLat) * 10); a++)
    for (let b = Math.floor((c.lon - dLon) * 10); b <= Math.floor((c.lon + dLon) * 10); b++) if (idx.set.has(`t_${a}_${b}`)) keys.push(`t_${a}_${b}`);
  const rows = (await Promise.all(keys.map(tile))).flat();
  const minRes = +f.min_res_m || 0, minArea = +f.min_area_m2 || 0, nearMask = (f.near || []).reduce((a, b) => a | b, 0), maxLife = f.max_life ?? null, maxBld = f.max_bld ?? null;
  const hits = [];
  for (const [id, kind, lat, lon, area, road, rd, res, score, name, rlat, rlon, nf = 0, nb = -1, nl = -1] of rows) {
    if (nearMask && !(nf & nearMask)) continue;
    if (maxLife !== null && nl >= 0 && nl > maxLife) continue;
    if (maxBld !== null && nb >= 0 && nb > maxBld) continue;
    if (!f.kinds.includes(kindGroup(kind))) continue;
    if (kindGroup(kind) === "open" && area < minArea) continue;
    if (res < minRes) continue;
    if (f.need_road && !(road && rd >= 0 && rd <= 25)) continue;
    const d = dist(c, { lat, lon }); if (d > R) continue;
    hits.push({ id, kind, lat, lon, area_m2: area || null, road, road_dist_m: rd >= 0 ? rd : null, near_res_bld_m: res >= 400 ? 9999 : res, score, name, road_lat: rlat, road_lon: rlon, near_flags: nf, bld_500m: nb, life_500m: nl });
  }
  hits.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const h of hits) { if (kept.every((k) => dist(k, h) >= 300)) kept.push(h); if (kept.length >= 40) break; }
  const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) + "+09:00";
  return kept.map((h) => ({ ...h, _doc: "r:" + h.id, temp: true, status: "후보", region: label, found_at: now, finders: [], source: "osm-geofabrik",
    rv_url: `https://map.kakao.com/link/roadview/${h.road_lat},${h.road_lon}` }));
}
async function search(useMe) {
  const { toast } = D(), f = readReqForm();
  if (!f.kinds.length) return toast("종류를 하나 이상 골라 주십시오.");
  if (!useMe && !f.place) return toast("지역을 적거나 '내 위치에서 탐색'을 눌러 주십시오.");
  const btns = [$("#rqSend"), $("#rqMe")]; btns.forEach((b) => b.disabled = true);
  $("#radarRead").textContent = "탐색 중… 띠… 띠…"; X.scanning = true;
  try {
    let c;
    if (useMe) { try { c = await myPos(); } catch { throw new Error("위치를 못 읽었습니다. 지역 이름으로 탐색해 주십시오."); } }
    else { c = await geocode(f.place); if (!c) throw new Error(`'${f.place}' 위치를 못 찾았습니다. 다른 이름으로 적어 보십시오.`); }
    const label = useMe ? "내 위치" : f.place;
    const res = await runSearch(f, c, label);
    X.filter.kinds = new Set(f.kinds); X.filter.minArea = 0; X.filter.status = "열린 곳"; X.filter.scope = "전체"; syncFilterUI();
    X.results = []; setSub("radar"); setCenter(c.lat, c.lon, label, f.radius_km);
    saveRecent({ ...f, place: label, lat: c.lat, lon: c.lon, found: res.length, at: Date.now() });
    // 띠띠 하며 하나씩 나타나기
    const byNear = res.slice().sort((a, b) => dist(c, b) - dist(c, a));
    for (const r of byNear) { X.results.push(r); joinAll(); beep(dist(c, r) < f.radius_km * 333 ? 1760 : 1320, 0.05, 0.07); await new Promise((ok) => setTimeout(ok, 90)); }
    toast(res.length ? `후보 ${res.length}곳을 찾았습니다. 마음에 드는 곳은 카드에서 저장하십시오.` : "조건에 맞는 곳이 없습니다. 반경을 넓히거나 조건을 풀어 보십시오.");
  } catch (e) { toast(e.message || "탐색 실패"); }
  X.scanning = false; btns.forEach((b) => b.disabled = false); drawRadar();
}
function recent() { try { return JSON.parse(localStorage.getItem("da-recent") || "[]"); } catch { return []; } }
function saveRecent(r) {
  const list = [r, ...recent().filter((x) => !(x.place === r.place && x.radius_km === r.radius_km))].slice(0, 8);
  try { localStorage.setItem("da-recent", JSON.stringify(list)); } catch {}
  renderReqs();
}
function myPos() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no();
    navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), () => no(), { timeout: 8000, maximumAge: 60000 });
  });
}
function setCenter(lat, lon, label, rkm) {
  X.center = { lat, lon }; X.centerLabel = label || "중심"; if (rkm) X.radiusKm = rkm;
  $("#rdRadius").value = String(X.radiusKm); psSync(); chipsSync();
  drawRadar(); drawMap();
  if (X.map) X.map.setView([lat, lon], X.radiusKm <= 2 ? 14 : X.radiusKm <= 5 ? 13 : 11);
}
function renderReqs() {
  const { esc } = D(), box = $("#rqList"), list = recent();
  box.innerHTML = list.length ? list.map((r, i) => `<li style="display:block;position:relative;padding-right:44px"><button class="rqx" data-rqdel="${i}" type="button" aria-label="${esc(r.place)} 기록 지우기">X</button><b>${esc(r.place)}</b> <span class="badge">${esc(r.found)}곳</span>
      <div class="note">반경 ${esc(r.radius_km)}km · ${esc((r.kinds || []).map((k) => KINDS[k] || k).join(", "))}${r.min_area_m2 ? ` · ${esc(r.min_area_m2)}㎡ 이상` : ""} · 주거 ${esc(r.min_res_m)}m 밖${r.need_road ? " · 차 진입" : ""}</div>
      <div class="row" style="margin-top:6px"><button class="btn sm" data-again="${i}" type="button">이 조건으로 다시</button></div></li>`).join("")
    : `<li class="note">아직 탐색 기록이 없습니다. 이 기록은 이 기기에만 남습니다.</li>`;
  box.querySelectorAll("[data-rqdel]").forEach((b) => b.addEventListener("click", () => {
    const left = list.filter((_, i) => i !== +b.dataset.rqdel);
    try { localStorage.setItem("da-recent", JSON.stringify(left)); } catch {}
    renderReqs();
  }));
  box.querySelectorAll("[data-again]").forEach((b) => b.addEventListener("click", () => {
    const r = list[+b.dataset.again];
    $("#rqPlace").value = r.place === "내 위치" ? "" : r.place; $("#rqRadius").value = r.radius_km; $("#rqArea").value = r.min_area_m2; $("#rqRes").value = r.min_res_m; $("#rqRoad").checked = !!r.need_road;
    document.querySelectorAll("[name=rqKind]").forEach((c) => { c.checked = (r.kinds || []).includes(c.value); }); psSync();
    search(r.place === "내 위치");
  }));
}

/* ───── 지도에 보이는 장소 (종류는 탐색 조건과 같이 움직임) ───── */
function syncFilterUI() {
  document.querySelectorAll("[name=rqKind]").forEach((c) => { c.checked = X.filter.kinds.has(c.value); }); psSync();
  $("#fStatus").value = X.filter.status; psSync();
}

/* ───── 에이전트 연결 (관리자) ───── */
function renderAgent() {
  const box = $("#agentBox"); if (!box) return;
  if (!X.adminOn) { box.hidden = true; return; }
  box.hidden = false;
  const site = "https://github.com/junoshonen/Dopamine-apocalypse/blob/main/scout/AGENT.md";
  const order = X.token ? `너는 Dopamine Apocalypse 장소 탐색 에이전트입니다.\n1) ${site} 를 읽고 그대로 따릅니다.\n2) 연결 키: ${X.token}\n3) 내가 정해 주는 지역을 설명서의 방법대로 꼼꼼히 조사하고, 찾은 장소를 사이트로 보냅니다.` : "";
  box.innerHTML = `<h3>외부 에이전트 연결 <span class="badge">관리자 · 선택</span></h3>
    <p class="note" style="margin-top:0">탐색은 사이트의 탐색 엔진이 합니다. 다른 사람 컴퓨터의 에이전트(Claude Code, Codex 등)도 같이 찾게 하려면 아래 지시문을 주십시오. 키가 새면 새로 발급하십시오.</p>
    ${X.token ? `<textarea id="agOrder" readonly style="width:100%;min-height:120px;background:#111214;border:2px solid var(--mid);padding:10px;font-size:14px">${D().esc(order)}</textarea>
      <div class="row"><button class="btn sm" id="agCopy" type="button">지시문 복사</button><button class="btn sm" id="agPull" type="button">들어온 결과 지금 합치기</button><button class="btn sm" id="agNew" type="button">키 새로 발급</button></div>`
      : `<div class="row"><button class="btn sm" id="agNew" type="button">연결 키 발급</button></div>`}
    <details style="margin-top:12px"><summary class="btn sm" style="display:inline-block">결과 파일 직접 올리기</summary>
      <p class="note">spots_*.json 파일을 고르면 형식을 검사하고 합칩니다. 올린 장소는 대원 모두에게 공유됩니다. 수백 곳이면 1~2분 걸립니다.</p><input type="file" id="spFile" accept=".json,application/json,text/plain"></details>
    <p class="note" id="agMsg" style="margin-top:10px;color:var(--fire)"></p>`;
  const nb = $("#agNew");
  nb.onclick = async () => {
    if (X.token && nb.dataset.armed !== "1") { nb.dataset.armed = "1"; nb.textContent = "이전 키는 못 쓰게 됩니다. 발급할까?"; return; }
    try { await pullInbox(); } catch {}
    const tok = [...crypto.getRandomValues(new Uint8Array(18))].map((b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
    try { await D().S.fb.setDoc(D().S.fb.doc(D().S.fb.db, "secret", "agent"), { token: tok, at: new Date().toISOString() }); X.token = tok; renderAgent(); D().toast("연결 키를 발급했습니다."); }
    catch (e) { D().toast("발급 실패: " + e.code); }
  };
  const cp = $("#agCopy");
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText($("#agOrder").value); D().toast("지시문을 복사했습니다."); } catch { $("#agOrder").select(); D().toast("자동 복사가 막혀서 선택해 뒀습니다. Ctrl+C로 복사하십시오."); } };
  const pl = $("#agPull");
  if (pl) pl.onclick = () => { agSay("들어온 결과 확인 중…"); pullInbox(true).catch((e) => { D().toast("합치기 실패: " + (e.code || e.message)); agSay("합치기 실패: " + (e.code || e.message)); }); };
  $("#spFile").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    agSay(`${f.name} 읽는 중…`);
    let raw; try { raw = JSON.parse(await f.text()); } catch { agSay("JSON을 읽지 못했습니다. 파일이 깨졌거나 JSON이 아닙니다."); return D().toast("JSON을 읽지 못했습니다."); }
    const arr = normalize(raw);
    if (!arr) { agSay("파일 안에서 장소 목록(배열)을 찾지 못했습니다."); return; }
    const good = [], bad = [];
    arr.forEach((x, i) => { const er = check(x); (er ? bad : good).push(er ? `${i + 1}번째: ${er}` : x); });
    if (!good.length) { agSay(`올릴 수 있는 장소가 없습니다. 형식 오류 ${bad.length}건 (예: ${bad[0] || "-"})`); return; }
    agSay(`올리는 중… 0/${good.length}`);
    try {
      const r = await mergeSpots(good, true, (n, t) => agSay(`올리는 중… ${n}/${t}`));
      agSay(`올리기 끝: 새 장소 ${r.added}곳, 갱신 ${r.updated}곳${bad.length ? `, 형식 오류로 뺀 것 ${bad.length}건 (예: ${bad[0]})` : ""}. 대원 모두에게 공유됐습니다.`);
      D().toast(`새 장소 ${r.added}곳, 갱신 ${r.updated}곳`);
    } catch (er) { agSay("올리기 실패: " + (er.code || er.message)); D().toast("올리기 실패: " + (er.code || er.message)); }
    e.target.value = "";
  };
}

function joinAll() {
  const m = new Map(), saved = new Set();
  for (const x of [...X.shared, ...X.mine]) { m.set(x._doc, x); saved.add(x.id); }
  for (const r of X.results) if (!saved.has(r.id)) m.set(r._doc, r);
  X.spots = [...m.values()];
  if (X.sel?.startsWith("r:")) { const r = X.results.find((x) => x._doc === X.sel); const s = r && X.mine.find((x) => x.id === r.id); if (s) X.sel = s._doc; }
  drawRadar(); drawMap(); if (X.sel) openCard(X.sel);
}

/* ───── 시작·정지 ───── */
export function stop() { X.unsubs.forEach((u) => u()); X.unsubs = []; X.spots = []; X.mine = []; X.shared = []; X.reqs = []; X.adminOn = false; X.token = null; }
export function start() {
  const { S } = D(); stop();
  const { db, collection, onSnapshot, query, orderBy } = S.fb;
  const { where } = S.fb, uid = S.user.uid;
  const join = joinAll;
  X.unsubs.push(onSnapshot(query(collection(db, "spots"), where("owner", "==", uid)), (q) => { X.mine = q.docs.map((d) => ({ _doc: d.id, ...d.data() })); join(); }, (e) => D().toast("내 탐색 결과를 불러오지 못했습니다: " + e.code)));
  X.unsubs.push(onSnapshot(query(collection(db, "spots"), where("shared", "==", true)), (q) => { X.shared = q.docs.map((d) => ({ _doc: d.id, ...d.data() })); join(); }, () => {}));
  renderReqs(); tileIndex().catch(() => { $("#exBuilt").textContent = "전국 후보 파일 준비 중입니다."; });
  renderAgent();
}
export async function admin(on) {
  X.adminOn = on;
  if (on) {
    try { const d = await D().S.fb.getDoc(D().S.fb.doc(D().S.fb.db, "secret", "agent")); X.token = d.exists() ? d.data().token : null; } catch { X.token = null; }
    pullInbox().catch(() => {});
  }
  renderAgent();
}
export function render() {
  $("#exGate").hidden = true; $("#exBody").hidden = X.sub === "tip";
  if (!X.idxTried) { X.idxTried = true; renderReqs(); tileIndex().catch(() => { $("#exBuilt").textContent = "전국 후보 파일 준비 중입니다."; }); }
  setTimeout(() => { ensureMap(); X.map?.invalidateSize(); drawMap(); drawRadar(); }, 50);
}

/* ───── 플스식 설정 줄: ◀ 값 ▶ 과 켜기/끄기 (값은 숨긴 입력칸에 그대로 둔다) ───── */
const KSEL = (v) => `[name=rqKind][value=${v}]`, NSEL = (v) => `[name=rqNear][value="${v}"]`;
const PS = [
  { k: "지역", t: "text", id: "rqPlace", h: "탐사할 곳의 이름을 적습니다. 동네, 섬, 공장지대 이름이면 됩니다. 비우고 '내 위치에서 탐사'를 눌러도 됩니다." },
  { k: "반경", t: "cy", id: "rqRadius", o: [1, 2, 3, 5, 10, 20, 30], f: (v) => v + "km", h: "지역 가운데에서 몇 km 안을 찾을지 정합니다." },
  { k: "종류 · 주변 환경", t: "dd", grp: [
      ["찾을 곳", [[KSEL("bridge"), "다리 밑"], [KSEL("abandoned"), "폐시설"], [KSEL("open"), "빈 땅"]]],
      ["이 근처만 · 안 고르면 상관없음", [[NSEL("1"), "공사장 근처"], [NSEL("2"), "논밭·시골 근처"], [NSEL("4"), "산·숲 근처"], [NSEL("8"), "물가·둔치 근처"], [NSEL("16"), "항구 근처"], [NSEL("32"), "국립공원·보호구역 근처"]]]],
    h: "누르면 목록이 펼쳐집니다. 다리 밑·폐시설·빈 땅 중 하나 이상 고릅니다. '근처'를 고르면 그 근처만 찾고, 안 고르면 어디든 찾습니다." },
  { k: "500m 안 생활시설", t: "cy", id: "rqLife", o: ["", 0, 1, 2, 3, 5, 10], f: (v) => v === "" ? "상관없음" : v + "곳 이하", h: "가게, 식당, 편의점, 학교, 병원, 사무실을 셉니다. 적을수록 조용합니다." },
  { k: "가장 가까운 집", t: "cy", id: "rqRes", o: [0, 50, 100, 200, 300, 500], f: (v) => +v ? v + "m 이상" : "상관없음", h: "가장 가까운 집까지의 거리입니다. 멀수록 소리 걱정이 줄어듭니다." },
  { k: "차량 진입", t: "tg", id: "rqRoad", h: "차가 들어갈 수 있는 길이 붙어 있는 곳만 찾습니다. 장비를 싣고 가려면 켜 둡니다." },
  { k: "500m 안 쓰이는 건물", t: "cy", id: "rqBld", o: ["", 5, 10, 20, 50, 100], f: (v) => v === "" ? "상관없음" : v + "채 이하", h: "사람이 쓰는 건물 수입니다. 폐건물과 공사 중인 건물은 세지 않습니다." },
  { k: "빈 땅 최소 면적", t: "cy", id: "rqArea", o: [0, 100, 200, 500, 1000, 3000], f: (v) => +v ? (+v).toLocaleString() + "㎡ 이상" : "상관없음", h: "빈 땅을 찾을 때 이보다 좁은 곳은 뺍니다." },
  { k: "메모", t: "text", id: "rqMemo", h: "나중에 볼 메모입니다." }
];
const PS2 = [
  { g: "지도와 레이더에 띄울 장소" },
  { k: "보기", t: "sel", id: "fScope" },
  { k: "상태", t: "sel", id: "fStatus" }
];
const PSL = { s: PS, r: PS2 };
const psEl = (r) => r.id ? document.getElementById(r.id) : document.querySelector(r.sel);
const mcNow = (r) => r.it.map(([s]) => (document.querySelector(s)?.checked ? 1 : 0));
const mcText = (r) => { const on = r.it.filter((_, i) => mcNow(r)[i]).map(([, l]) => l); return on.length ? on.join(" · ") : r.none; };
const ddText = (r) => {
  const on = (g) => g.filter(([s]) => document.querySelector(s)?.checked).map(([, l]) => l);
  const k = on(r.grp[0][1]), n = on(r.grp[1][1]);
  return (k.length ? k.join(" · ") : "고른 곳 없음") + (n.length ? " / " + n.map((x) => x.replace(" 근처", "")).join(" · ") + " 근처" : "");
};
function psVal(r) {
  if (r.t === "dd") return `<span class="cy ddc"><span class="ar ddg" aria-hidden="true"></span><b>${D().esc(ddText(r))}</b><span class="ar dda" aria-hidden="true">▼</span></span>`;
  if (r.t === "mc") return `<span class="cy"><button class="ar" type="button" data-d="-1" aria-label="${r.k} 앞으로">◀</button><b>${D().esc(mcText(r))}</b><button class="ar" type="button" data-d="1" aria-label="${r.k} 다음">▶</button></span>`;
  const el = psEl(r); if (!el) return "";
  if (r.t === "tg") return `<span class="cy${el.checked ? " y" : ""}"><button class="ar" type="button" data-d="-1" aria-label="${r.k} 바꾸기">◀</button><b>${el.checked ? "켜기" : "끄기"}</b><button class="ar" type="button" data-d="1" aria-label="${r.k} 바꾸기">▶</button></span>`;
  if (r.t === "sel") return `<span class="cy"><button class="ar" type="button" data-d="-1" aria-label="${r.k} 앞으로">◀</button><b>${D().esc(el.options[el.selectedIndex]?.text || "")}</b><button class="ar" type="button" data-d="1" aria-label="${r.k} 다음">▶</button></span>`;
  if (r.t === "cy") return `<span class="cy"><button class="ar" type="button" data-d="-1" aria-label="${r.k} 줄이기">◀</button><b>${r.f(el.value)}</b><button class="ar" type="button" data-d="1" aria-label="${r.k} 늘리기">▶</button></span>`;
  return "";
}
function psStep(r, d) {
  if (r.t === "mc") {
    const now = mcNow(r).join(""), cur = r.c.findIndex((x) => x.join("") === now), i = cur < 0 ? (d > 0 ? 0 : r.c.length - 1) : (cur + d + r.c.length) % r.c.length;
    r.it.forEach(([s], j) => { const el = document.querySelector(s); if (el && el.checked !== !!r.c[i][j]) { el.checked = !!r.c[i][j]; el.dispatchEvent(new Event("change")); } });
    return psSync();
  }
  const el = psEl(r); if (!el) return;
  if (r.t === "tg") { el.checked = !el.checked; el.dispatchEvent(new Event("change")); }
  else if (r.t === "sel") { const n = el.options.length; el.selectedIndex = (el.selectedIndex + d + n) % n; el.dispatchEvent(new Event("change")); }
  else if (r.t === "cy") {
    const cur = r.o.findIndex((x) => String(x) === String(el.value)), i = cur < 0 ? 0 : (cur + d + r.o.length) % r.o.length;
    el.value = String(r.o[i]); el.dispatchEvent(new Event("change"));
  }
  psSync();
}
function psPick(box, L, i) {
  const r = L[i];
  box.querySelectorAll(".pr").forEach((x) => x.classList.toggle("on", +x.dataset.i === i));
  if (box.id === "psList" && r.h) { PSEL = i; psHelp(); }
}
let PSEL = -1;
function psNow(r) {
  if (r.t === "dd") return ddText(r);
  if (r.t === "mc") return mcText(r);
  const el = psEl(r); if (!el) return "";
  if (r.t === "tg") return el.checked ? "켜기" : "끄기";
  if (r.t === "cy") return r.f(el.value);
  return el.value.trim();
}
function psHelp() {
  const r = PS[PSEL]; if (!r) return;
  const v = psNow(r);
  $("#psHelp").innerHTML = `<h3>${D().esc(r.k)}</h3><p>${D().esc(r.h)}</p>${v ? `<p>지금 · <b>${D().esc(v)}</b></p>` : ""}`;
}
export function psSync() {
  document.querySelectorAll(".ps .pr").forEach((row) => { const r = PSL[row.dataset.l][+row.dataset.i]; if (r.t !== "text") row.querySelector(".v").innerHTML = psVal(r); });
  document.querySelectorAll(".pdd input[data-s]").forEach((c) => { c.checked = !!document.querySelector(c.dataset.s)?.checked; });
  psHelp();
}
function psBuild(box, L, key) {
  if (!box) return;
  let fd = false;
  box.innerHTML = L.map((r, i) => r.g ? ((fd = !!r.fold), `<div class="pg${r.fold ? " pgf" : ""}"${r.fold ? ' role="button" tabindex="0"' : ""}>${r.g}${r.fold ? '<span class="pga">▾</span>' : ""}</div>`) :
    `<div class="pr${r.t === "dd" ? " ddr" : ""}${fd ? " fd" : ""}" role="listitem" tabindex="0" data-l="${key}" data-i="${i}"${r.t === "dd" ? ' aria-expanded="false"' : ""}><span class="k">${r.k}</span><span class="v">${r.t === "text" ? "" : psVal(r)}</span></div>` +
    (r.t === "dd" ? `<div class="pdd" hidden data-i="${i}">${r.grp.flatMap(([, items]) => items).map(([s, l]) => `<label class="pdl"><input type="checkbox" data-s='${s}'> ${l}</label>`).join("")}</div>` : "")).join("");
  box.querySelectorAll(".pgf").forEach((g) => { const t = () => box.classList.toggle("open"); g.addEventListener("click", t); g.addEventListener("keydown", (ev) => { if (ev.key === "Enter") t(); }); });
  box.querySelectorAll(".pdd input[data-s]").forEach((c) => c.addEventListener("change", () => {
    const el = document.querySelector(c.dataset.s); if (!el) return;
    el.checked = c.checked; el.dispatchEvent(new Event("change")); psSync();
  }));
  setTimeout(psSync, 0);
  // 글자 칸은 원래 입력칸을 그대로 옮겨 쓴다
  box.querySelectorAll(".pr").forEach((row) => {
    const r = L[+row.dataset.i];
    if (r.t === "text") { const el = psEl(r); el.classList.add("tx"); el.removeAttribute("style"); row.querySelector(".v").replaceWith(el); }
    row.addEventListener("click", (ev) => {
      psPick(box, L, +row.dataset.i);
      const ar = ev.target.closest(".ar");
      if (r.t === "dd") { const p = box.querySelector(`.pdd[data-i="${row.dataset.i}"]`); p.hidden = !p.hidden; row.setAttribute("aria-expanded", String(!p.hidden)); return; }
      if (ar) psStep(r, +ar.dataset.d); else if (r.t === "tg") psStep(r, 1); else if (r.t === "text") psEl(r).focus();
    });
    row.addEventListener("focusin", () => psPick(box, L, +row.dataset.i));
    row.addEventListener("keydown", (ev) => {
      if (ev.target.tagName === "INPUT") return;
      if ((ev.key === "ArrowLeft" || ev.key === "ArrowRight") && r.t !== "dd") { ev.preventDefault(); psStep(r, ev.key === "ArrowLeft" ? -1 : 1); }
      if ((ev.key === "Enter" || ev.key === " ") && r.t === "dd") { ev.preventDefault(); row.click(); return; }
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); if (r.t === "tg") psStep(r, 1); else if (r.t === "text") psEl(r).focus(); }
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); const rows = [...box.querySelectorAll(".pr")], k = rows.indexOf(row) + (ev.key === "ArrowDown" ? 1 : -1); rows[k]?.focus(); }
    });
  });
}

/* ───── 화면 연결 (한 번) ───── */

/* ───── 내가 아는 베뉴 제보 ───── */
const TIP = { pos: null, picking: false, mark: null, photos: [] };
// 사진은 작게 줄여서(긴 변 900px, JPEG) 제보 문서에 같이 담는다
function shrink(file) {
  return new Promise((ok, no) => {
    const im = new Image(), url = URL.createObjectURL(file);
    im.onload = () => {
      let q = 0.7, max = 900, out = "";
      for (let i = 0; i < 4; i++) {
        const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement("canvas");
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        out = c.toDataURL("image/jpeg", q); if (out.length < 220000) break; q -= 0.15; max = Math.round(max * 0.8);
      }
      URL.revokeObjectURL(url); ok(out);
    };
    im.onerror = () => { URL.revokeObjectURL(url); no(new Error("사진을 읽지 못했습니다")); };
    im.src = url;
  });
}
function tipThumbs() {
  const box = $("#tipThumbs");
  box.innerHTML = [0, 1, 2].map((i) => TIP.photos[i]
    ? `<div class="slot"><img src="${TIP.photos[i]}" alt="제보 사진 ${i + 1}"><button class="rm" data-rm="${i}" type="button" aria-label="사진 빼기">X</button></div>`
    : `<button class="slot" type="button" data-add aria-label="사진 넣기">+</button>`).join("");
  box.querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => { TIP.photos.splice(+b.dataset.rm, 1); tipThumbs(); });
  box.querySelectorAll("[data-add]").forEach((b) => b.onclick = () => $("#tipPhotos").click());
}
function tipSetPos(lat, lon, label) {
  TIP.pos = { lat: +lat.toFixed(6), lon: +lon.toFixed(6) };
  $("#tipPos").textContent = `위치: ${label ? label + " · " : ""}${TIP.pos.lat}, ${TIP.pos.lon}`;
  ensureMap(); if (X.map) { if (TIP.mark) TIP.mark.remove(); TIP.mark = L.circleMarker([lat, lon], { radius: 9, color: "#5F9B45", weight: 3, fillOpacity: .2 }).addTo(X.map); X.map.setView([lat, lon], 15); }
}
async function tipSend() {
  const { S, toast } = D(), u = S.user;
  if (!u) return toast("제보는 메인 메뉴의 프로필에서 구글로 등록한 뒤에 할 수 있습니다.");
  const name = $("#tipName").value.trim(), memo = $("#tipMemo").value.trim(), where = $("#tipWhere").value.trim();
  if (!name) return toast("장소 이름을 적어 주십시오.");
  if (!where && !TIP.pos) return toast("주소를 적어 주십시오. 내 위치나 지도에서 찍기도 됩니다.");
  if (!memo) return toast("설명을 한두 줄 적어 주십시오.");
  if (!TIP.pos && where) { const g = await geocode(where).catch(() => null); if (g) tipSetPos(g.lat, g.lon, g.label); }
  if (!TIP.pos) return toast("위치를 정해 주십시오. 주소를 적거나 내 위치, 지도에서 찍기를 씁니다.");
  const been = $("#tipBeen").checked, kind = $("#tipKind").value;
  const spot = { id: `tip-${u.uid.slice(0, 6)}-${Date.now()}`, kind, name, region: where, address: where, lat: TIP.pos.lat, lon: TIP.pos.lon };
  $("#tipSend").disabled = true;
  try {
    await S.fb.addDoc(S.fb.collection(S.fb.db, "reports"), { uid: u.uid, name: S.profile?.nick || u.displayName || "", type: "직접 제보", been, spot, memo, photos: TIP.photos.slice(0, 3), status: "새 제보", at: S.fb.serverTimestamp() });
    toast("운영진에게 제보했습니다. 고맙습니다!");
    ["#tipName", "#tipMemo", "#tipWhere"].forEach((s) => $(s).value = ""); $("#tipBeen").checked = false; $("#tipPos").textContent = ""; TIP.pos = null; TIP.photos = []; tipThumbs(); $("#tipPhotos").value = ""; if (TIP.mark) { TIP.mark.remove(); TIP.mark = null; }
    D().bunker?.onFind(spot, "report", been ? 3 : 1);
  } catch (er) { toast("제보 실패: " + (er.code || er.message)); }
  $("#tipSend").disabled = false;
}
export function setSub(t) {
  const SUBS = ["search", "radar", "map", "tip"];
  if (SUBS.includes(t)) X.sub = t; else if (!X.sub || X.sub === "tip") X.sub = "search";
  document.querySelectorAll(".exsub").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ex === (X.sub === "map" ? "radar" : X.sub))));
  $("#ex-tip").hidden = X.sub !== "tip"; $("#exBody").hidden = X.sub === "tip";
  for (const k of ["search", "radar", "map"]) $("#ex-" + k).hidden = X.sub !== k;
  const card = $("#spotCard"), slot = X.sub === "map" ? $("#spotSlotM") : $("#spotSlotR");
  if (card && slot && card.parentElement !== slot) slot.appendChild(card);
  if (X.sub === "map") setTimeout(() => { ensureMap(); X.map?.invalidateSize(); drawMap(); }, 30);
  if (X.sub === "radar") drawRadar();
  chipsSync();
}
function chipsSync() { document.querySelectorAll("#rdChips [data-km]").forEach((b) => b.classList.toggle("on", +b.dataset.km === X.radiusKm)); }
function setRadius(k) { X.radiusKm = k; $("#rdRadius").value = String(k); chipsSync(); drawRadar(); drawMap(); }
/* 지도 탭 왼쪽 목록 */
function renderMapList() {
  const box = $("#mList"); if (!box) return;
  const { esc } = D(), list = visible().slice().sort((a, b) => (b.near_res_bld_m ?? 0) - (a.near_res_bld_m ?? 0)).slice(0, 60);
  box.innerHTML = list.map((s) => {
    const grp = kindGroup(s.kind), nr = s.near_res_bld_m;
    const sub = [s.region, nr != null ? (nr >= 9999 ? "근처에 집 없음" : "집까지 " + km(nr)) : ""].filter(Boolean).join(" · ");
    return `<div class="mr${X.sel === s._doc ? " on" : ""}" role="listitem" tabindex="0" data-id="${esc(s._doc)}"><span class="n"><i>${GLYPH[grp]}</i>${esc(s.name || KINDS[grp])}</span><span class="d">${esc(sub)}</span></div>`;
  }).join("") || `<div class="empty">아직 찾은 장소가 없습니다. 탐사 탭에서 탐사를 시작하십시오.</div>`;
  box.querySelectorAll(".mr").forEach((r) => {
    const go = () => { openCard(r.dataset.id); const s = X.spots.find((x) => x._doc === r.dataset.id); if (s && X.map) X.map.setView([s.lat, s.lon], Math.max(X.map.getZoom(), 15)); };
    r.addEventListener("click", go); r.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); });
  });
}
function wireTip() {
  document.querySelectorAll(".exsub").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.ex === "tip") { location.hash = "tip"; return; }
    setSub(b.dataset.ex); if (location.hash !== "#explore") history.replaceState(null, "", "#explore");
  }));
  $("#tipSend").addEventListener("click", tipSend);
  $("#tipPhotos").addEventListener("change", async (ev) => {
    for (const f of [...ev.target.files]) {
      if (TIP.photos.length >= 3) { D().toast("사진은 3장까지입니다."); break; }
      try { TIP.photos.push(await shrink(f)); } catch (er) { D().toast(er.message); }
    }
    ev.target.value = ""; tipThumbs();
  });
  $("#tipMe").addEventListener("click", async () => { try { const c = await myPos(); tipSetPos(c.lat, c.lon, "내 위치"); } catch { D().toast("위치를 못 읽었습니다. 주소를 적어 주십시오."); } });
  $("#tipPick").addEventListener("click", (e) => {
    ensureMap(); if (!X.map) return;
    TIP.picking = !TIP.picking; e.target.setAttribute("aria-pressed", String(TIP.picking)); e.target.textContent = TIP.picking ? "지도를 누르십시오" : "지도에서 고르기";
    if (TIP.picking) {
      setSub("map"); D().toast("지도에서 베뉴 위치를 누르십시오.");
      X.map.once("click", (ev) => { TIP.picking = false; e.target.setAttribute("aria-pressed", "false"); e.target.textContent = "지도에서 고르기"; tipSetPos(ev.latlng.lat, ev.latlng.lng, "지도에서 고름"); location.hash = "tip"; });
    }
  });
}

export function wire() {
  wireTip();
  $("#rqSend").addEventListener("click", () => search(false));
  tipThumbs();
  $("#rqReset").addEventListener("click", () => {
    const set = (id, v) => { $(id).value = v; };
    set("#rqPlace", ""); set("#rqRadius", "3"); set("#rqLife", "3"); set("#rqBld", ""); set("#rqRes", "100"); set("#rqArea", "200"); set("#rqMemo", "");
    $("#rqRoad").checked = true;
    document.querySelectorAll("[name=rqKind]").forEach((c) => { c.checked = true; c.dispatchEvent(new Event("change")); });
    document.querySelectorAll("[name=rqNear]").forEach((c) => { c.checked = false; });
    psSync(); D().toast("기본값으로 되돌렸습니다.");
  });
  document.querySelectorAll("#rdChips [data-km]").forEach((b) => b.addEventListener("click", () => setRadius(+b.dataset.km)));
  document.querySelectorAll("[data-go-ex]").forEach((b) => b.addEventListener("click", () => setSub(b.dataset.goEx)));
  $("#mSat").addEventListener("click", (ev) => {
    ensureMap(); if (!X.map) return;
    const on = !X.map.hasLayer(X.sat); on ? X.sat.addTo(X.map) : X.sat.remove();
    $("#exMap").classList.toggle("sat", on); ev.target.setAttribute("aria-pressed", String(on)); ev.target.textContent = on ? "일반 지도" : "위성 사진";
  });
  $("#rqMe").addEventListener("click", () => search(true));
  $("#rqPlace").addEventListener("keydown", (e) => { if (e.key === "Enter") search(false); });
  $("#rdMe").addEventListener("click", async () => {
    try { const c = await myPos(); setCenter(c.lat, c.lon, "내 위치"); }
    catch { D().toast("위치를 못 읽었습니다. 요청 목록에서 중심을 고르십시오."); }
  });
  $("#rdRadius").addEventListener("change", (e) => { X.radiusKm = +e.target.value; drawRadar(); drawMap(); });
  $("#rdSound").addEventListener("click", (e) => { X.sound = !X.sound; e.target.textContent = X.sound ? "소리 끄기" : "소리 켜기"; e.target.setAttribute("aria-pressed", String(X.sound)); if (X.sound) beep(1320); });
  document.querySelectorAll("[name=rqKind]").forEach((c) => c.addEventListener("change", () => { c.checked ? X.filter.kinds.add(c.value) : X.filter.kinds.delete(c.value); drawRadar(); drawMap(); }));
  $("#fStatus").addEventListener("change", (e) => { X.filter.status = e.target.value; drawRadar(); drawMap(); });
  $("#fScope").addEventListener("change", (e) => { X.filter.scope = e.target.value; drawRadar(); drawMap(); });
  $("#fStatus").innerHTML = ["열린 곳", "전체", ...STATUSES].map((s) => `<option>${s}</option>`).join("");
  psBuild($("#psList"), PS, "s"); psBuild($("#psRadar"), PS2, "r");
  drawRadar();
  requestAnimationFrame(spin);
}
