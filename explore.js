// 탐험 탭: 탐색 요청(조건 입력) → 외부 에이전트가 찾아서 보냄 → 레이더·지도에 표시
// app.js가 window.DA = { S, toast, esc, fmt, login } 를 넘겨 준다.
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
  let g = `<defs><radialGradient id="face" cx="50%" cy="45%"><stop offset="0" stop-color="#2b2d31"/><stop offset="1" stop-color="#141517"/></radialGradient>
    <linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f4f4f2" stop-opacity="0"/><stop offset="1" stop-color="#f4f4f2" stop-opacity=".35"/></linearGradient></defs>`;
  // 시계 몸통과 용두
  g += `<rect x="${C - 14}" y="6" width="28" height="18" fill="#5c5e65" stroke="#f4f4f2" stroke-width="3"/><rect x="${C - 6}" y="0" width="12" height="8" fill="#a6a8ae"/>`;
  g += `<circle cx="${C}" cy="${C + 6}" r="${Rr + 26}" fill="#3a3b40" stroke="#f4f4f2" stroke-width="4"/><circle cx="${C}" cy="${C + 6}" r="${Rr + 8}" fill="url(#face)" stroke="#a6a8ae" stroke-width="2"/>`;
  const cy = C + 6;
  for (let i = 0; i < 60; i++) {
    const a = rad(i * 6), long = i % 5 === 0, r1 = Rr + 6, r2 = long ? Rr - 6 : Rr;
    g += `<line x1="${C + r1 * Math.sin(a)}" y1="${cy - r1 * Math.cos(a)}" x2="${C + r2 * Math.sin(a)}" y2="${cy - r2 * Math.cos(a)}" stroke="#a6a8ae" stroke-width="${long ? 3 : 1}"/>`;
  }
  for (let k = 1; k <= 4; k++) {
    const r = Rr * k / 4;
    g += `<circle cx="${C}" cy="${cy}" r="${r}" fill="none" stroke="#5c5e65" stroke-width="2" stroke-dasharray="${k === 4 ? "0" : "4 4"}"/>`;
    g += `<text x="${C + 4}" y="${cy - r + 14}" fill="#a6a8ae" font-size="12">${km(X.radiusKm * 1000 * k / 4)}</text>`;
  }
  g += `<line x1="${C}" y1="${cy - Rr}" x2="${C}" y2="${cy + Rr}" stroke="#2f3034"/><line x1="${C - Rr}" y1="${cy}" x2="${C + Rr}" y2="${cy}" stroke="#2f3034"/>`;
  g += `<text x="${C}" y="${cy - Rr - 12}" fill="#f4f4f2" font-size="14" text-anchor="middle" font-weight="700">N</text>`;
  g += `<g id="sweepArm"><path d="M${C},${cy} L${C},${cy - Rr} A${Rr},${Rr} 0 0,1 ${C + Rr * Math.sin(rad(28))},${cy - Rr * Math.cos(rad(28))} Z" fill="url(#sweep)" transform="rotate(-28 ${C} ${cy})"/><line x1="${C}" y1="${cy}" x2="${C}" y2="${cy - Rr}" stroke="#f4f4f2" stroke-width="3"/></g>`;
  for (const o of list) {
    const r = Rr * o.d / (X.radiusKm * 1000), x = C + r * Math.sin(rad(o.b)), y = cy - r * Math.cos(rad(o.b)), grp = kindGroup(o.s.kind);
    const col = o.s.status === "거점확정" ? "#ff7a3d" : "#f4f4f2";
    g += `<g class="blip" data-id="${D().esc(o.s._doc)}" tabindex="0" role="button" aria-label="${D().esc(o.s.name || KINDS[grp])} ${km(o.d)}" style="cursor:pointer">
      <circle cx="${x}" cy="${y}" r="16" fill="transparent"/><text class="bl" x="${x}" y="${y + 6}" fill="${col}" font-size="${X.sel === o.s._doc ? 22 : 17}" text-anchor="middle" opacity=".35">${GLYPH[grp]}</text></g>`;
  }
  g += `<circle cx="${C}" cy="${cy}" r="6" fill="#f4f4f2"/>`;
  svg.innerHTML = g;
  svg.querySelectorAll(".blip").forEach((b) => {
    const pick = () => openCard(b.dataset.id);
    b.addEventListener("click", pick);
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
  });
  const near = list.slice().sort((a, b) => a.d - b.d)[0];
  $("#radarRead").textContent = !X.center ? "중심을 고르면 레이더가 돌아요." :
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
  if (X.center) X.ring = L.circle([X.center.lat, X.center.lon], { radius: X.radiusKm * 1000, color: "#1c1d20", weight: 2, fill: false, dashArray: "6 6" }).addTo(X.map);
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
  X.sel = docId; drawRadar();
  const s = X.spots.find((x) => x._doc === docId), box = $("#spotCard"), { esc } = D();
  if (!s) { box.innerHTML = ""; return; }
  const grp = kindGroup(s.kind), name = s.name || s.public_title || `${KINDS[grp]} · ${s.region || ""}`.trim();
  const d = X.center ? km(dist(X.center, s)) : "";
  const kakao = `https://map.kakao.com/link/map/${encodeURIComponent(name || "후보")},${s.lat},${s.lon}`;
  const rv = s.rv_url || `https://map.kakao.com/link/roadview/${s.road_lat ?? s.lat},${s.road_lon ?? s.lon}`;
  const rvImgs = (s.img_rv || []).filter((u) => /^data:image\//.test(u)).map((u) => `<img alt="로드뷰" src="${esc(u)}" style="width:100%;margin-top:6px">`).join("");
  box.innerHTML = `<h3>${GLYPH[grp]} ${esc(name)} <span class="badge">${esc(s.status)}</span></h3>
    ${satHTML(s.lat, s.lon)}${rvImgs}
    <table style="margin-top:10px"><tbody>
      <tr><th>종류</th><td>${esc(KINDS[grp])} (${esc(s.kind)})</td></tr>
      ${s.area_m2 ? `<tr><th>면적</th><td>${Math.round(s.area_m2).toLocaleString()}㎡</td></tr>` : ""}
      ${s.score != null ? `<tr><th>점수</th><td>${esc(s.score)}</td></tr>` : ""}
      ${s.road ? `<tr><th>진입 도로</th><td>${esc(s.road)}${s.road_dist_m != null ? ` · ${Math.round(s.road_dist_m)}m` : ""}</td></tr>` : ""}
      ${s.near_res_bld_m != null ? `<tr><th>가까운 주거</th><td>${s.near_res_bld_m >= 9999 ? "반경 안에 없음" : km(s.near_res_bld_m)}</td></tr>` : ""}
      ${s.life_500m >= 0 || s.bld_500m >= 0 ? `<tr><th>500m 안</th><td>${s.life_500m >= 0 ? `생활시설 ${s.life_500m}곳` : ""}${s.bld_500m >= 0 ? ` · 쓰이는 건물 ${s.bld_500m}채` : ""}</td></tr>` : ""}
      ${s.near_flags ? `<tr><th>주변</th><td>${esc(nearText(s.near_flags))}</td></tr>` : ""}
      ${d ? `<tr><th>중심에서</th><td>${d}</td></tr>` : ""}
      <tr><th>찾은 사람</th><td>${esc((s.finders || [s.finder]).join(", "))}${s.found_by ? ` · ${esc(s.found_by)}` : ""}</td></tr>
    </tbody></table>
    <div class="row"><a class="btn sm" href="${esc(kakao)}" target="_blank" rel="noopener">카카오맵</a><a class="btn sm" href="${esc(rv)}" target="_blank" rel="noopener">카카오 로드뷰</a></div>
    <p class="note">사유지·공공부지일 수 있어요. 들어가기 전에 출입 허가를 꼭 확인하세요.</p>
    ${s.temp ? `<div class="row"><button class="btn" id="spSave" type="button">내 목록에 저장</button><span class="note">저장하면 상태를 바꾸고 답사 기록을 남기고 대원들과 공유할 수 있어요.</span></div>` : ""}
    <div class="row"${s.temp ? " hidden" : ""}>${s.owner === D().S.user?.uid ? `<button class="btn sm" id="spShare" type="button">${s.shared ? "공유 끄기 (나만 보기)" : "대원들과 공유"}</button>` : ""}<span class="note">${s.shared ? `대원들과 공유됨 · ${esc(s.ownerName || "")}` : "나만 보는 탐색 결과"}</span></div>
    <div${s.temp ? " hidden" : ""}><label class="note" for="spStatus">상태</label>
    <select id="spStatus" style="width:100%;background:#111214;border:2px solid var(--mid);padding:8px;font-size:16px">${STATUSES.map((x) => `<option${x === s.status ? " selected" : ""}>${x}</option>`).join("")}</select>
    <h3 style="margin-top:14px">답사 기록</h3>
    <ul class="users">${(s.notes || []).map((n) => `<li style="display:block">${esc(typeof n === "string" ? n : n.text)}<br><span class="note">${esc(n.by || "")} ${esc(n.at || "")}</span></li>`).join("") || `<li class="note">아직 기록이 없어요.</li>`}</ul>
    <div class="row"><input id="spNote" placeholder="예) 11/30 답사, 진입로 비포장, 울타리 없음" style="flex:1;background:#111214;border:2px solid var(--mid);padding:8px;font-size:16px"><button class="btn sm" id="spNoteBtn" type="button">남기기</button></div></div>`;
  if (s.temp) {
    $("#spSave").onclick = async () => {
      const u = D().S.user, { _doc, temp, finders, ...sp } = s;
      try { await mergeSpots([{ ...sp, finder: (D().S.profile?.nick || u.displayName || u.email), found_by: "탐험 탭 탐색" }]); D().toast("내 목록에 저장했어요."); }
      catch (e) { D().toast("저장 실패: " + (e.code || e.message)); }
    };
  }
  const ref = () => D().S.fb.doc(D().S.fb.db, "spots", s._doc);
  const sh = s.temp ? null : $("#spShare");
  if (sh) sh.onclick = () => { const on = !s.shared; D().S.fb.updateDoc(ref(), { shared: on }).then(() => { D().toast(on ? "대원들과 공유했어요." : "나만 보도록 바꿨어요."); }, (er) => D().toast("실패: " + er.code)); };
  if (!s.temp) $("#spStatus").onchange = (e) => D().S.fb.updateDoc(ref(), { status: e.target.value }).then(() => D().toast("상태를 바꿨어요."), (er) => D().toast("실패: " + er.code));
  if (!s.temp) $("#spNoteBtn").onclick = () => {
    const t = $("#spNote").value.trim(); if (!t) return;
    const u = D().S.user;
    D().S.fb.updateDoc(ref(), { notes: D().S.fb.arrayUnion({ text: t, by: (D().S.profile?.nick || u.displayName || u.email), at: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ") }) })
      .then(() => D().toast("기록을 남겼어요."), (er) => D().toast("실패: " + er.code));
  };
  // 답사(로드뷰 확인) → 제보(관리자에게 발송)
  const rep = document.createElement("div"), sid = String(s.id), seen = X.visited.has(sid), sent = X.reported.has(sid);
  rep.className = "win pad"; rep.style.marginTop = "12px";
  rep.innerHTML = `<h3 style="margin-top:0">답사와 제보</h3>
    <p class="note">① <b>답사</b>로 로드뷰를 직접 확인하고 ② 쓸 만하면 <b>제보</b>로 관리자에게 보내요. 제보한 곳에서만 물건을 발견해요.</p>
    <div class="row"><a class="btn sm" id="spVisit" href="${esc(rv)}" target="_blank" rel="noopener">${seen ? "답사함 ✓" : "답사 (로드뷰 보기)"}</a></div>
    <div class="row" style="margin-top:8px"${seen && !sent ? "" : " hidden"} id="spRepRow"><input id="spRepMemo" maxlength="300" placeholder="왜 좋은지 한 줄 (예: 진입로 넓고 주변에 집 없음)" style="flex:1;background:#111214;border:2px solid var(--mid);padding:8px;font-size:16px"><button class="btn sm" id="spRep" type="button">제보</button></div>
    <p class="note" id="spRepDone"${sent ? "" : " hidden"}>제보했어요. 관리자가 원탁 제보함에서 확인해요.</p>`;
  box.appendChild(rep);
  $("#spVisit").addEventListener("click", () => {
    X.visited.add(sid); try { localStorage.setItem("da-visited", JSON.stringify([...X.visited].slice(-300))); } catch {}
    $("#spVisit").textContent = "답사함 ✓"; if (!X.reported.has(sid)) $("#spRepRow").hidden = false;
  });
  $("#spRep").onclick = async () => {
    const { S } = D(), u = S.user; if (!u) return D().toast("제보는 구글로 등록한 대원만 할 수 있어요.");
    const memo = $("#spRepMemo").value.trim();
    const spot = Object.fromEntries(Object.entries({ id: sid, kind: s.kind, name: s.name || "", region: s.region || "", lat: s.lat, lon: s.lon, area_m2: s.area_m2 ?? null, road: s.road || "", road_dist_m: s.road_dist_m ?? null, near_res_m: s.near_res_bld_m ?? null, score: s.score ?? null }).filter(([, v]) => v !== undefined));
    $("#spRep").disabled = true;
    try {
      await S.fb.addDoc(S.fb.collection(S.fb.db, "reports"), { uid: u.uid, name: S.profile?.nick || u.displayName || "", spot, memo, status: "새 제보", at: S.fb.serverTimestamp() });
      X.reported.add(sid); try { localStorage.setItem("da-reported", JSON.stringify([...X.reported].slice(-300))); } catch {}
      $("#spRepRow").hidden = true; $("#spRepDone").hidden = false; D().toast("관리자에게 제보했어요.");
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
// 에이전트 결과를 너그럽게 읽는다: {spots:[...]}도 받고, 빠진 칸은 채운다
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
  if (q.empty) { if (loud) { D().toast("아직 들어온 결과가 없어요."); agSay("들어온 결과 없음. 에이전트가 지금 키로 보냈는지 확인하세요. 결과를 파일로 받았다면 아래 '결과 파일 직접 올리기'를 쓰세요."); } return; }
  const ok = [], bad = [];
  for (const d of q.docs) { const sp = d.data(), e = check(sp); (e ? bad : ok).push({ d, sp, e }); }
  agSay(`합치는 중… 0/${ok.length}`);
  const r = await mergeSpots(ok.map((x) => x.sp), true, (n, t) => agSay(`합치는 중… ${n}/${t}`));
  for (const x of [...ok, ...bad]) await deleteDoc(x.d.ref);
  agSay(`합침 끝: 새 장소 ${r.added}곳, 갱신 ${r.updated}곳${bad.length ? `, 형식 오류 ${bad.length}건` : ""}. 대원 모두에게 공유됐어요.`);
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
  if (!r.ok) throw new Error("아직 전국 후보 파일이 준비되지 않았어요. 잠시 후 다시 해 보세요.");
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
  if (!D().S.user) { toast("탐색은 구글로 등록한 대원만 할 수 있어요. 오른쪽 위 '구글로 등록'을 눌러 주세요."); $("#exGate").classList.remove("blink"); void $("#exGate").offsetWidth; $("#exGate").classList.add("blink"); return; }
  if (!f.kinds.length) return toast("종류를 하나 이상 골라 주세요.");
  if (!useMe && !f.place) return toast("지역을 적거나 '내 위치에서 탐색'을 눌러 주세요.");
  const btns = [$("#rqSend"), $("#rqMe")]; btns.forEach((b) => b.disabled = true);
  $("#radarRead").textContent = "탐색 중… 띠… 띠…"; X.scanning = true;
  try {
    let c;
    if (useMe) { try { c = await myPos(); } catch { throw new Error("위치를 못 읽었어요. 지역 이름으로 탐색해 주세요."); } }
    else { c = await geocode(f.place); if (!c) throw new Error(`'${f.place}' 위치를 못 찾았어요. 다른 이름으로 적어 보세요.`); }
    const label = useMe ? "내 위치" : f.place;
    const res = await runSearch(f, c, label);
    X.filter.kinds = new Set(f.kinds); X.filter.minArea = 0; X.filter.status = "열린 곳"; X.filter.scope = "전체"; syncFilterUI();
    X.results = []; setCenter(c.lat, c.lon, label, f.radius_km);
    saveRecent({ ...f, place: label, lat: c.lat, lon: c.lon, found: res.length, at: Date.now() });
    // 띠띠 하며 하나씩 나타나기
    const byNear = res.slice().sort((a, b) => dist(c, b) - dist(c, a));
    for (const r of byNear) { X.results.push(r); joinAll(); beep(dist(c, r) < f.radius_km * 333 ? 1760 : 1320, 0.05, 0.07); await new Promise((ok) => setTimeout(ok, 90)); }
    toast(res.length ? `후보 ${res.length}곳을 찾았어요. 마음에 드는 곳은 카드에서 저장하세요.` : "조건에 맞는 곳이 없어요. 반경을 넓히거나 조건을 풀어 보세요.");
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
  $("#rdRadius").value = String(X.radiusKm);
  drawRadar(); drawMap();
  if (X.map) X.map.setView([lat, lon], X.radiusKm <= 2 ? 14 : X.radiusKm <= 5 ? 13 : 11);
}
function renderReqs() {
  const { esc } = D(), box = $("#rqList"), list = recent();
  box.innerHTML = list.length ? list.map((r, i) => `<li style="display:block"><b>${esc(r.place)}</b> <span class="badge">${esc(r.found)}곳</span>
      <div class="note">반경 ${esc(r.radius_km)}km · ${esc((r.kinds || []).map((k) => KINDS[k] || k).join(", "))}${r.min_area_m2 ? ` · ${esc(r.min_area_m2)}㎡ 이상` : ""} · 주거 ${esc(r.min_res_m)}m 밖${r.need_road ? " · 차 진입" : ""}</div>
      <div class="row" style="margin-top:6px"><button class="btn sm" data-again="${i}" type="button">이 조건으로 다시</button></div></li>`).join("")
    : `<li class="note">아직 탐색 기록이 없어요. 이 기록은 이 기기에만 남아요.</li>`;
  box.querySelectorAll("[data-again]").forEach((b) => b.addEventListener("click", () => {
    const r = list[+b.dataset.again];
    $("#rqPlace").value = r.place === "내 위치" ? "" : r.place; $("#rqRadius").value = r.radius_km; $("#rqArea").value = r.min_area_m2; $("#rqRes").value = r.min_res_m; $("#rqRoad").checked = !!r.need_road;
    document.querySelectorAll("[name=rqKind]").forEach((c) => { c.checked = (r.kinds || []).includes(c.value); });
    search(r.place === "내 위치");
  }));
}

/* ───── 걸러 보기 ───── */
function syncFilterUI() {
  document.querySelectorAll("[name=fKind]").forEach((c) => { c.checked = X.filter.kinds.has(c.value); });
  $("#fStatus").value = X.filter.status; $("#fArea").value = X.filter.minArea || "";
}

/* ───── 에이전트 연결 (관리자) ───── */
function renderAgent() {
  const box = $("#agentBox"); if (!box) return;
  if (!X.adminOn) { box.hidden = true; return; }
  box.hidden = false;
  const site = "https://github.com/junoshonen/Dopamine-apocalypse/blob/main/scout/AGENT.md";
  const order = X.token ? `너는 Dopamine Apocalypse 장소 탐색 에이전트다.\n1) ${site} 를 읽고 그대로 따른다.\n2) 연결 키: ${X.token}\n3) 내가 정해 주는 지역을 설명서의 방법대로 꼼꼼히 조사하고, 찾은 장소를 사이트로 보낸다.` : "";
  box.innerHTML = `<h3>외부 에이전트 연결 <span class="badge">관리자 · 선택</span></h3>
    <p class="note" style="margin-top:0">탐색은 사이트의 탐색 엔진이 합니다. 다른 사람 컴퓨터의 에이전트(Claude Code, Codex 등)도 같이 찾게 하려면 아래 지시문을 주세요. 키가 새면 새로 발급하세요.</p>
    ${X.token ? `<textarea id="agOrder" readonly style="width:100%;min-height:120px;background:#111214;border:2px solid var(--mid);padding:10px;font-size:14px">${D().esc(order)}</textarea>
      <div class="row"><button class="btn sm" id="agCopy" type="button">지시문 복사</button><button class="btn sm" id="agPull" type="button">들어온 결과 지금 합치기</button><button class="btn sm" id="agNew" type="button">키 새로 발급</button></div>`
      : `<div class="row"><button class="btn sm" id="agNew" type="button">연결 키 발급</button></div>`}
    <details style="margin-top:12px"><summary class="btn sm" style="display:inline-block">결과 파일 직접 올리기</summary>
      <p class="note">spots_*.json 파일을 고르면 형식을 검사하고 합칩니다. 올린 장소는 대원 모두에게 공유돼요. 수백 곳이면 1~2분 걸려요.</p><input type="file" id="spFile" accept=".json,application/json,text/plain"></details>
    <p class="note" id="agMsg" style="margin-top:10px;color:var(--fire)"></p>`;
  const nb = $("#agNew");
  nb.onclick = async () => {
    if (X.token && nb.dataset.armed !== "1") { nb.dataset.armed = "1"; nb.textContent = "이전 키는 못 쓰게 돼요. 발급할까?"; return; }
    try { await pullInbox(); } catch {}
    const tok = [...crypto.getRandomValues(new Uint8Array(18))].map((b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
    try { await D().S.fb.setDoc(D().S.fb.doc(D().S.fb.db, "secret", "agent"), { token: tok, at: new Date().toISOString() }); X.token = tok; renderAgent(); D().toast("연결 키를 발급했어요."); }
    catch (e) { D().toast("발급 실패: " + e.code); }
  };
  const cp = $("#agCopy");
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText($("#agOrder").value); D().toast("지시문을 복사했어요."); } catch { $("#agOrder").select(); D().toast("자동 복사가 막혀서 선택해 뒀어요. Ctrl+C로 복사하세요."); } };
  const pl = $("#agPull");
  if (pl) pl.onclick = () => { agSay("들어온 결과 확인 중…"); pullInbox(true).catch((e) => { D().toast("합치기 실패: " + (e.code || e.message)); agSay("합치기 실패: " + (e.code || e.message)); }); };
  $("#spFile").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    agSay(`${f.name} 읽는 중…`);
    let raw; try { raw = JSON.parse(await f.text()); } catch { agSay("JSON을 읽지 못했어요. 파일이 깨졌거나 JSON이 아니에요."); return D().toast("JSON을 읽지 못했어요."); }
    const arr = normalize(raw);
    if (!arr) { agSay("파일 안에서 장소 목록(배열)을 찾지 못했어요."); return; }
    const good = [], bad = [];
    arr.forEach((x, i) => { const er = check(x); (er ? bad : good).push(er ? `${i + 1}번째: ${er}` : x); });
    if (!good.length) { agSay(`올릴 수 있는 장소가 없어요. 형식 오류 ${bad.length}건 (예: ${bad[0] || "-"})`); return; }
    agSay(`올리는 중… 0/${good.length}`);
    try {
      const r = await mergeSpots(good, true, (n, t) => agSay(`올리는 중… ${n}/${t}`));
      agSay(`올리기 끝: 새 장소 ${r.added}곳, 갱신 ${r.updated}곳${bad.length ? `, 형식 오류로 뺀 것 ${bad.length}건 (예: ${bad[0]})` : ""}. 대원 모두에게 공유됐어요.`);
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
  X.unsubs.push(onSnapshot(query(collection(db, "spots"), where("owner", "==", uid)), (q) => { X.mine = q.docs.map((d) => ({ _doc: d.id, ...d.data() })); join(); }, (e) => D().toast("내 탐색 결과를 불러오지 못했어요: " + e.code)));
  X.unsubs.push(onSnapshot(query(collection(db, "spots"), where("shared", "==", true)), (q) => { X.shared = q.docs.map((d) => ({ _doc: d.id, ...d.data() })); join(); }, () => {}));
  renderReqs(); tileIndex().catch(() => { $("#exBuilt").textContent = "전국 후보 파일 준비 중이에요."; });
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
  const { S } = D(), on = !!(S.fb && S.user);
  $("#exGate").hidden = on; $("#exBody").hidden = X.sub === "tip";
  setTimeout(() => { ensureMap(); X.map?.invalidateSize(); drawMap(); drawRadar(); }, 50);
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
    im.onerror = () => { URL.revokeObjectURL(url); no(new Error("사진을 읽지 못했어요")); };
    im.src = url;
  });
}
function tipThumbs() {
  $("#tipThumbs").innerHTML = TIP.photos.map((p, i) => `<span style="position:relative;display:inline-block"><img src="${p}" alt="" style="width:80px;height:80px;object-fit:cover;border:2px solid var(--mid)"><button class="btn sm" data-rm="${i}" type="button" style="position:absolute;top:2px;right:2px;min-height:0;padding:0 6px">X</button></span>`).join("");
  $("#tipThumbs").querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => { TIP.photos.splice(+b.dataset.rm, 1); tipThumbs(); });
}
function tipSetPos(lat, lon, label) {
  TIP.pos = { lat: +lat.toFixed(6), lon: +lon.toFixed(6) };
  $("#tipPos").textContent = `위치: ${label ? label + " · " : ""}${TIP.pos.lat}, ${TIP.pos.lon}`;
  ensureMap(); if (X.map) { if (TIP.mark) TIP.mark.remove(); TIP.mark = L.circleMarker([lat, lon], { radius: 9, color: "#ff7a3d", weight: 3, fillOpacity: .2 }).addTo(X.map); X.map.setView([lat, lon], 15); }
}
async function tipSend() {
  const { S, toast } = D(), u = S.user;
  if (!u) return toast("제보는 구글로 등록한 대원만 할 수 있어요.");
  const name = $("#tipName").value.trim(), memo = $("#tipMemo").value.trim(), where = $("#tipWhere").value.trim();
  if (!name) return toast("장소 이름을 적어 주세요.");
  if (!where && !TIP.pos) return toast("주소를 적어 주세요. 내 위치나 지도에서 찍기도 돼요.");
  if (!memo) return toast("설명을 한두 줄 적어 주세요.");
  if (!TIP.pos && where) { const g = await geocode(where).catch(() => null); if (g) tipSetPos(g.lat, g.lon, g.label); }
  if (!TIP.pos) return toast("위치를 정해 주세요. 주소를 적거나 내 위치, 지도에서 찍기를 써요.");
  const been = $("#tipBeen").checked, kind = $("#tipKind").value;
  const spot = { id: `tip-${u.uid.slice(0, 6)}-${Date.now()}`, kind, name, region: where, address: where, lat: TIP.pos.lat, lon: TIP.pos.lon };
  $("#tipSend").disabled = true;
  try {
    await S.fb.addDoc(S.fb.collection(S.fb.db, "reports"), { uid: u.uid, name: S.profile?.nick || u.displayName || "", type: "직접 제보", been, spot, memo, photos: TIP.photos.slice(0, 3), status: "새 제보", at: S.fb.serverTimestamp() });
    toast("운영진에게 제보했어요. 고마워요!");
    ["#tipName", "#tipMemo", "#tipWhere"].forEach((s) => $(s).value = ""); $("#tipBeen").checked = false; $("#tipPos").textContent = ""; TIP.pos = null; TIP.photos = []; tipThumbs(); $("#tipPhotos").value = ""; if (TIP.mark) { TIP.mark.remove(); TIP.mark = null; }
    D().bunker?.onFind(spot, "report", been ? 3 : 1);
  } catch (er) { toast("제보 실패: " + (er.code || er.message)); }
  $("#tipSend").disabled = false;
}
export function setSub(t) {
  X.sub = t === "tip" ? "tip" : "search";
  document.querySelectorAll(".exsub").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ex === X.sub)));
  $("#ex-tip").hidden = X.sub !== "tip"; $("#exBody").hidden = X.sub === "tip";
  if (X.sub === "search") setTimeout(() => X.map?.invalidateSize(), 30);
}
function wireTip() {
  document.querySelectorAll(".exsub").forEach((b) => b.addEventListener("click", () => { location.hash = b.dataset.ex === "tip" ? "tip" : "explore"; }));
  $("#tipSend").addEventListener("click", tipSend);
  $("#tipPhotos").addEventListener("change", async (ev) => {
    for (const f of [...ev.target.files]) {
      if (TIP.photos.length >= 3) { D().toast("사진은 3장까지예요."); break; }
      try { TIP.photos.push(await shrink(f)); } catch (er) { D().toast(er.message); }
    }
    ev.target.value = ""; tipThumbs();
  });
  $("#tipMe").addEventListener("click", async () => { try { const c = await myPos(); tipSetPos(c.lat, c.lon, "내 위치"); } catch { D().toast("위치를 못 읽었어요. 주소를 적어 주세요."); } });
  $("#tipPick").addEventListener("click", (e) => {
    ensureMap(); if (!X.map) return;
    TIP.picking = !TIP.picking; e.target.setAttribute("aria-pressed", String(TIP.picking)); e.target.textContent = TIP.picking ? "지도를 누르세요" : "지도에서 찍기";
    if (TIP.picking) {
      setSub("search"); D().toast("지도에서 베뉴 위치를 누르세요."); $("#exMap").scrollIntoView({ behavior: "smooth", block: "center" });
      X.map.once("click", (ev) => { TIP.picking = false; e.target.setAttribute("aria-pressed", "false"); e.target.textContent = "지도에서 찍기"; tipSetPos(ev.latlng.lat, ev.latlng.lng, "지도에서 찍음"); setSub("tip"); setTimeout(() => $("#tipBox").scrollIntoView({ behavior: "smooth", block: "center" }), 60); });
    }
  });
}

export function wire() {
  wireTip();
  $("#rqSend").addEventListener("click", () => search(false));
  $("#rqMe").addEventListener("click", () => search(true));
  $("#rqPlace").addEventListener("keydown", (e) => { if (e.key === "Enter") search(false); });
  $("#rdMe").addEventListener("click", async () => {
    try { const c = await myPos(); setCenter(c.lat, c.lon, "내 위치"); }
    catch { D().toast("위치를 못 읽었어요. 요청 목록에서 중심을 고르세요."); }
  });
  $("#rdRadius").addEventListener("change", (e) => { X.radiusKm = +e.target.value; drawRadar(); drawMap(); });
  $("#rdSound").addEventListener("click", (e) => { X.sound = !X.sound; e.target.textContent = X.sound ? "소리 끄기" : "소리 켜기"; e.target.setAttribute("aria-pressed", String(X.sound)); if (X.sound) beep(1320); });
  document.querySelectorAll("[name=fKind]").forEach((c) => c.addEventListener("change", () => { c.checked ? X.filter.kinds.add(c.value) : X.filter.kinds.delete(c.value); drawRadar(); drawMap(); }));
  $("#fStatus").addEventListener("change", (e) => { X.filter.status = e.target.value; drawRadar(); drawMap(); });
  $("#fScope").addEventListener("change", (e) => { X.filter.scope = e.target.value; drawRadar(); drawMap(); });
  $("#fArea").addEventListener("input", (e) => { X.filter.minArea = +e.target.value || 0; drawRadar(); drawMap(); });
  $("#fStatus").innerHTML = ["열린 곳", "전체", ...STATUSES].map((s) => `<option>${s}</option>`).join("");
  drawRadar();
  requestAnimationFrame(spin);
}
