// 벙커 1단계: 내 벙커(방·배낭·보관함·만들기·두고 온 것·탐사 일지) + 탐사에서 물건 발견
import { ITEMS } from "./items-data.js?v=1211141925";

const D = () => window.DA;
const $ = (s) => document.querySelector(s);
const BY_NAME = Object.fromEntries(ITEMS.map((x) => [x.name, x]));
const BY_ID = Object.fromEntries(ITEMS.map((x) => [x.id, x]));
const NEARBY = ["철물점", "약국", "마트·편의점", "공연장·레코드점", "옷·장비", "벙커 가구"];
const KIND_PLACE = {
  bridge: "다리 밑", abandoned: "폐시설·사무실", quarry: "산·채석장", bare_rock: "산·채석장", scree: "산·채석장",
  grass: "산·채석장", meadow: "산·채석장", grassland: "산·채석장", landfill: "매립지", sand: "해안·방조제",
  shingle: "해안·방조제", brownfield: "재개발·공사장", greenfield: "재개발·공사장", parking: "주차장·주유소",
  construction: "재개발·공사장", heath: "산·채석장", scrub: "산·채석장",
};
const KIND_WORD = { bridge: "다리 밑", abandoned: "폐시설", parking: "주차장", landfill: "매립지", sand: "모래밭", shingle: "자갈밭", quarry: "채석장" };
const RECIPES = [
  { need: ["손전등", "건전지"], make: "켜지는 손전등", icon: "손전등", line: "건전지를 끼우자 불이 들어왔습니다. 밤길이 조금 덜 무섭습니다." },
  { need: ["방수포", "밧줄"], make: "비가림막", icon: "방수포", furn: true, line: "방수포를 밧줄로 당겨 맸습니다. 이제 비가 와도 불을 지킬 수 있습니다." },
  { need: ["드럼통", "철망"], make: "화로", icon: "드럼통", furn: true, line: "드럼통 위에 철망을 얹었습니다. 오뎅탕을 끓일 자리가 생겼습니다." },
  { need: ["팔레트", "담요"], make: "잠자리", icon: "매트리스", furn: true, line: "팔레트 위에 담요를 깔았습니다. 바닥 냉기가 올라오지 않습니다." },
  { need: ["카세트 플레이어", "카세트테이프", "건전지"], make: "음악이 나오는 카세트", icon: "카세트 플레이어", furn: true, line: "테이프를 감아 넣고 건전지를 끼웠습니다. 늘어진 소리가 벙커를 채웁니다." },
  { need: ["자전거 바퀴", "팔레트"], make: "수레", icon: "외바퀴 수레", line: "팔레트에 바퀴를 달았습니다. 한 번에 더 많이 챙길 수 있습니다." },
  { need: ["깨진 랜턴", "라이터"], make: "불 켜진 등불", icon: "깨진 랜턴", furn: true, line: "남은 심지에 불을 붙였습니다. 깨진 유리 사이로 빛이 샙니다." },
];
const SLOTS = [[1.6, 1.4], [3.6, 1.2], [5.6, 1.2], [1.2, 3.6], [1.2, 5.6], [3.4, 3.4], [5.6, 3.4], [3.4, 5.6], [5.8, 5.6], [7, 2.4], [2.4, 7], [7, 7]];

const B = { data: null, unsub: null, sel: null, pending: null };
const empty = () => ({ bag: [], stash: [], placed: {}, left: [], log: [], day: "", n: { report: 0 }, done: { reported: [] }, titles: [] });
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const stamp = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ").replace("-", ".");
const uid = () => Math.random().toString(36).slice(2, 10);
const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1); return w + ((c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28) ? a : b); };
const info = (it) => it.made ? { ...BY_NAME[it.icon], name: it.name, line: it.line, furn: !!it.furn } : BY_ID[it.id] || { name: "?", line: "" };
const img = (it, sz = 32) => `<img src="items/${(it.made ? BY_NAME[it.icon] : BY_ID[it.id])?.id}.png" width="${sz}" height="${sz}" alt="" style="image-rendering:pixelated">`;
export const placeOf = (s) => s.name || s.public_title || `${KIND_WORD[s.kind] || "공터"}${s.region ? ` · ${s.region}` : ""}`;
function cap() {
  const all = [...(B.data?.bag || []), ...(B.data?.stash || [])].map((x) => info(x).name);
  return 3 + (all.includes("수레") || all.includes("외바퀴 수레") ? 6 : all.includes("등산 배낭") ? 3 : all.includes("장바구니") ? 1 : 0);
}

/* ───── 저장 ───── */
async function save(next) {
  const { db, doc, setDoc } = D().S.fb, u = D().S.user;
  next.log = (next.log || []).slice(0, 80);
  B.data = next; render();
  try { await setDoc(doc(db, "bunkers", u.uid), next); } catch (e) { D().toast("벙커 저장 실패: " + (e.code || e.message)); }
}
const cur = () => { const d = structuredClone(B.data || empty()); d.done = d.done || {}; d.n = d.n || {}; if (d.day !== today()) { d.day = today(); d.n = { report: 0 }; } return d; };

/* ───── 발견 ───── */
function roll(spot, bonus) {
  const nf = spot.near_flags || 0;
  const place = nf & 16 && Math.random() < 0.5 ? "해안·방조제" : nf & 1 && Math.random() < 0.4 ? "재개발·공사장" : KIND_PLACE[spot.kind] || "재개발·공사장";
  const near = Math.random() < 0.25;
  const group = near ? NEARBY[Math.floor(Math.random() * NEARBY.length)] : place;
  const pool = ITEMS.filter((x) => x.place === group);
  const d20 = 1 + Math.floor(Math.random() * 20), tot = d20 + bonus;
  const maxTier = tot >= 17 ? 3 : tot >= 11 ? 2 : 1;
  let cand = pool.filter((x) => x.tier === maxTier);
  if (!cand.length) cand = pool.filter((x) => x.tier <= maxTier);
  if (!cand.length) cand = pool;
  const it = cand[Math.floor(Math.random() * cand.length)];
  const state = tot >= 15 ? "멀쩡함" : tot <= 5 ? "고장남" : (Math.random() < 0.5 ? "멀쩡함" : "낡음");
  return { item: { k: uid(), id: it.id, state }, d20, bonus, near, group };
}
function find(spot, bonus, why) {
  const r = roll(spot, bonus);
  B.pending = { ...r, spot: { id: String(spot.id), label: placeOf(spot), lat: spot.lat, lon: spot.lon }, why };
  showFind();
}
export function onSearch() {}
// 물건은 '제보'한 베뉴에서만 발견된다 (장소마다 한 번, 하루 3곳까지)
export function onFind(spot, how, bonus = 0) {
  if (how !== "report" || !D().S.user || !B.data) return;
  const d = cur(), id = String(spot.id);
  d.done.reported = d.done.reported || [];
  if (d.done.reported.includes(id)) return;
  if (d.n.report >= 3) return D().toast("오늘 제보로 수색할 수 있는 곳(3곳)을 다 썼습니다. 제보는 관리자에게 잘 갔습니다.");
  d.n.report = (d.n.report || 0) + 1; d.done.reported.push(id); B.data = d;
  find(spot, bonus, bonus >= 3 ? "직접 가 본 베뉴 제보" : "제보한 베뉴 수색");
}

/* ───── 발견 창 ───── */
function showFind() {
  const p = B.pending, dlg = $("#bkFind"), { esc } = D(); if (!p || !dlg) return;
  const it = info(p.item), full = (B.data?.bag || []).length >= cap();
  const where = p.near ? `${p.spot.label} 근처 ${p.group === "벙커 가구" ? "빈집" : p.group.split("·")[0]}` : p.spot.label;
  $("#bkFindBody").innerHTML = `
    <p class="note" style="margin:0">${esc(p.why)} · 수색 d20: <b>${p.d20}</b>${p.bonus ? ` +${p.bonus}` : ""}</p>
    <div style="display:flex;gap:14px;align-items:center;margin:14px 0">${img(p.item, 64)}
      <div><b style="font-size:17px">${esc(it.name)}</b> <span class="note">[${esc(p.item.state)}]</span><br><span>${esc(where)}에서 찾았습니다.</span><br><span class="note">${esc(it.line)}</span></div></div>
    ${full ? `<p class="note">배낭이 꽉 찼습니다(${cap()}칸). 대신 두고 갈 걸 고르거나, 이걸 두고 오십시오.</p>
      <div class="bk-bag">${B.data.bag.map((b) => `<button class="bk-slot" data-swap="${b.k}" type="button" title="${esc(info(b).name)} 두고 가기">${img(b)}<span>${esc(info(b).name)}</span></button>`).join("")}</div>` : ""}
    <div class="row" style="margin-top:14px">${full ? "" : `<button class="ptab" id="bkTake" type="button" aria-selected="true">배낭에 넣기</button>`}<button class="ptab" id="bkLeave" type="button">두고 오기</button></div>`;
  dlg.showModal();
  const done = (d, text) => { d.log.unshift({ at: stamp(), text }); B.pending = null; dlg.close(); save(d); };
  const take = $("#bkTake"); if (take) take.onclick = () => { const d = cur(); d.bag.push(p.item); done(d, `${where}. ${josa(it.name, "을", "를")} 찾아 배낭에 넣었습니다.`); };
  $("#bkLeave").onclick = () => { const d = cur(); leaveAt(d, p.spot, p.item); done(d, `${where}. ${josa(it.name, "을", "를")} 찾았지만 두고 왔습니다.`); };
  dlg.querySelectorAll("[data-swap]").forEach((b) => b.onclick = () => {
    const d = cur(), out = d.bag.find((x) => x.k === b.dataset.swap); d.bag = d.bag.filter((x) => x.k !== out.k); d.bag.push(p.item); leaveAt(d, p.spot, out);
    done(d, `${where}. ${josa(it.name, "을", "를")} 챙기고 ${josa(info(out).name, "은", "는")} 두고 왔습니다.`);
  });
}
function leaveAt(d, spot, item) {
  let L = d.left.find((x) => x.spot === spot.id);
  if (!L) { L = { spot: spot.id, label: spot.label, lat: spot.lat, lon: spot.lon, items: [] }; d.left.push(L); }
  L.items.push(item);
}
// 탐사 카드에 "두고 온 것 챙기기"
export function cardExtra(s, box) {
  const L = (B.data?.left || []).find((x) => x.spot === String(s.id)); if (!L || !L.items.length) return;
  const { esc } = D(), el = document.createElement("div");
  el.className = "row"; el.style.marginTop = "10px";
  el.innerHTML = `<span class="note">두고 온 것: ${L.items.map((i) => esc(info(i).name)).join(", ")}</span><button class="btn sm" type="button">챙기기</button>`;
  el.querySelector("button").onclick = () => {
    const d = cur(), Lx = d.left.find((x) => x.spot === L.spot), room = cap() - d.bag.length;
    if (room <= 0) return D().toast("배낭이 꽉 찼습니다. 벙커에 내려놓고 다시 옵니다.");
    const got = Lx.items.splice(0, room); d.bag.push(...got); if (!Lx.items.length) d.left = d.left.filter((x) => x !== Lx);
    const nm = got.map((g) => info(g).name).join(", ");
    d.log.unshift({ at: stamp(), text: `${Lx.label}에 다시 갔습니다. 두고 온 ${josa(nm, "을", "를")} 챙겼습니다.` });
    save(d); D().toast(`${got.length}개를 배낭에 넣었습니다.`); el.remove();
  };
  box.appendChild(el);
}

/* ───── 벙커 화면 ───── */
function roomSVG(d) {
  const C = Math.cos(Math.PI / 6), Sn = 0.5, s = 34, ox = 290, oy = 168, N = 8, H = 4.4;
  const P = (x, y, z) => [ox + (x - y) * C * s, oy + (x + y) * Sn * s - z * s];
  const poly = (pts, f) => `<polygon points="${pts.map((p) => P(...p).map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="${f}"/>`;
  let r = poly([[0, 0, 0], [0, N, 0], [0, N, H], [0, 0, H]], "#34363a") + poly([[0, 0, 0], [N, 0, 0], [N, 0, H], [0, 0, H]], "#2f3134") + poly([[0, 0, 0], [N, 0, 0], [N, N, 0], [0, N, 0]], "#3b3a37");
  for (let i = 1; i < N; i++) { const a = P(i, 0, 0), b = P(i, N, 0), c = P(0, i, 0), e = P(N, i, 0); r += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#35342f"/><line x1="${c[0]}" y1="${c[1]}" x2="${e[0]}" y2="${e[1]}" stroke="#35342f"/>`; }
  r += `<polyline points="${[P(0, N, H), P(0, 0, H), P(N, 0, H)].map((p) => p.join(",")).join(" ")}" fill="none" stroke="#55575c" stroke-width="1.2"/>`;
  const all = [...d.stash, ...d.bag];
  const order = SLOTS.map((p, i) => [p, i]).sort((a, b) => a[0][0] + a[0][1] - (b[0][0] + b[0][1]));
  for (const [[x, y], i] of order) {
    const k = d.placed[i], it = k && all.find((z) => z.k === k), [px, py] = P(x, y, 0);
    if (it) r += `<g class="bk-placed" data-slot="${i}" style="cursor:pointer"><ellipse cx="${px}" cy="${py}" rx="26" ry="9" fill="#0005"/><image href="items/${(it.made ? BY_NAME[it.icon] : BY_ID[it.id]).id}.png" x="${px - 32}" y="${py - 60}" width="64" height="64" style="image-rendering:pixelated"/></g>`;
    else if (B.sel) r += `<g class="bk-empty" data-slot="${i}" style="cursor:pointer"><ellipse cx="${px}" cy="${py}" rx="26" ry="12" fill="#5F9B4522" stroke="#5F9B45" stroke-dasharray="3 3"/></g>`;
  }
  return `<svg viewBox="0 0 580 470" style="width:100%;max-width:640px;display:block;margin:auto">${r}</svg>`;
}
const tabNow = () => document.querySelector(".bkt[aria-pressed=true]")?.dataset.bk || "bag";
export function render() {
  const box = $("#v-bunker"); if (!box) return;
  const { S, esc } = D(), on = !!S.user;
  $("#bkGate").hidden = on; $("#bkBody").hidden = !on; if (!on) return;
  const d = B.data || empty(), pr = S.profile || {}, c = cap(), tab = tabNow();
  const where = (it) => it.made ? "직접 만듦" : (BY_ID[it.id]?.place || "");
  const row = (key, left, right, imgHtml = "") => `<div class="li${B.pick === key ? " on" : ""}" role="listitem" tabindex="0" data-pick="${esc(key)}"><span class="l">${imgHtml}${left}</span><span class="r">${right}</span></div>`;
  // 목록
  $("#bkBagN").textContent = `${d.bag.length} / ${c}`;
  $("#bkBag").innerHTML = d.bag.map((it) => row("bag:" + it.k, esc(info(it).name), esc(where(it)), img(it, 32))).join("") || `<p class="emp">배낭이 비었습니다. 탐사에서 장소를 답사하고 제보하면 그곳에서 물건을 발견합니다.</p>`;
  const placedKs = new Set(Object.values(d.placed));
  $("#bkStashN").textContent = `${d.stash.length}개`;
  $("#bkStash").innerHTML = d.stash.map((it) => row("stash:" + it.k, esc(info(it).name), placedKs.has(it.k) ? "방에 있음" : esc(it.state || ""), img(it, 32))).join("") || `<p class="emp">아직 벙커에 들여놓은 물건이 없습니다.</p>`;
  const have = [...d.stash, ...d.bag], names = have.map((x) => info(x).name);
  const ok = RECIPES.filter((r) => r.need.every((n) => names.includes(n)));
  $("#bkMakeN").textContent = `${ok.length}개`;
  $("#bkMake").innerHTML = ok.map((r) => row("make:" + RECIPES.indexOf(r), esc(r.make), esc(r.need.join(" + ")), img({ made: 1, icon: r.icon }, 32))).join("") || `<p class="emp">지금 가진 것으로 만들 수 있는 게 없습니다. 물건 설명에 힌트가 숨어 있습니다.</p>`;
  $("#bkLeft").innerHTML = d.left.map((L, i) => row("left:" + i, esc(L.label), `${L.items.length}개`)).join("") || `<p class="emp">두고 온 것이 없습니다.</p>`;
  $("#bkLog").innerHTML = d.log.slice(0, 40).map((l, i) => `<div class="li"><span class="l">${esc(l.text)}</span><span class="r">${esc(l.at)}</span></div>`).join("") || `<p class="emp">아직 기록이 없습니다.</p>`;
  $("#bkRoom").innerHTML = roomSVG(d);
  const selIt = B.sel && d.stash.find((x) => x.k === B.sel);
  $("#bkHint").textContent = selIt ? `${josa(info(selIt).name, "을", "를")} 놓을 자리를 방에서 고르십시오(녹색 점선).` : "보관함에서 가구를 고르고 '방에 놓기'를 누르면 방에 둘 수 있습니다. 방에 놓인 물건을 누르면 다시 치웁니다.";
  // 오른쪽 패널: 고른 것이 있으면 그것, 없으면 내 정보
  const [kind, key] = (B.pick || "").split(":");
  let it = null, det = "";
  if (kind === "bag") it = d.bag.find((x) => x.k === key);
  if (kind === "stash") it = d.stash.find((x) => x.k === key);
  if (it && kind === tab) det = `${img(it, 64).replace("<img", '<img class="big"')}<p class="eb3">${esc(where(it) ? where(it) + (it.made ? "" : "에서 발견") : "")}</p><h2>${esc(info(it).name)}</h2><p>${esc(info(it).line)}</p><p class="note">상태 · ${esc(it.state || "-")}${info(it).furn ? " · 방에 놓을 수 있음" : ""}</p>`;
  else if (kind === "make" && tab === "make") { const r = RECIPES[+key]; if (r) det = `${img({ made: 1, icon: r.icon }, 64).replace("<img", '<img class="big"')}<p class="eb3">만들 수 있음</p><h2>${esc(r.make)}</h2><p>${esc(r.need.join(" + "))}을 써서 만듭니다.</p>`; }
  else if (kind === "left" && tab === "left") { const L = d.left[+key]; if (L) det = `<p class="eb3">두고 온 곳</p><h2>${esc(L.label)}</h2><p>${L.items.map((i) => esc(info(i).name)).join(", ")}</p><p class="note">탐사에서 그 장소를 다시 찾아 카드를 열면 챙길 수 있습니다.</p>`; }
  if (!det) det = `<p class="eb3">탐사대원</p><h2>${esc(pr.nick || "생존자")}</h2><p>${d.titles?.length ? `칭호 · ${esc(d.titles.join(", "))}` : "칭호 없음"}</p>
    <dl class="bk-dl">${pr.prevJob ? `<dt>멸망 이전</dt><dd>${esc(pr.prevJob)}</dd>` : ""}${pr.role ? `<dt>현재 역할</dt><dd>${esc(pr.role)}</dd>` : ""}<dt>물건</dt><dd>배낭 ${d.bag.length}/${c} · 보관 ${d.stash.length}</dd></dl>`;
  $("#bkProfile").classList.add("det"); $("#bkProfile").innerHTML = det;
  // 아래 버튼
  $("#bkDrop").hidden = tab !== "bag" || !d.bag.length;
  $("#bkDrop").textContent = kind === "bag" && it ? "벙커에 두기" : "전부 벙커에 두기";
  $("#bkFix").hidden = tab !== "bag";
  const pickIt = kind === "stash" && it;
  $("#bkPlace").hidden = tab !== "stash" || !(pickIt && info(it).furn && !placedKs.has(it.k));
  $("#bkMakeBtn").hidden = !(tab === "make" && kind === "make");
  wire();
}
function wire() {
  const box = $("#v-bunker");
  box.querySelectorAll("[data-pick]").forEach((r) => {
    r.onclick = () => { B.pick = r.dataset.pick; render(); };
    r.onkeydown = (ev) => { if (ev.key === "Enter") { B.pick = r.dataset.pick; render(); } };
  });
  box.querySelectorAll(".bk-empty").forEach((g) => g.onclick = () => { const d = cur(); d.placed[g.dataset.slot] = B.sel; B.sel = null; save(d); });
  box.querySelectorAll(".bk-placed").forEach((g) => g.onclick = () => { const d = cur(); delete d.placed[g.dataset.slot]; save(d); });
  $("#bkPlace").onclick = () => { const [, k] = (B.pick || "").split(":"); B.sel = k; document.querySelector('.bkt[data-bk="room"]').click(); };
  $("#bkFix").onclick = () => document.querySelector('.bkt[data-bk="make"]').click();
  $("#bkMakeBtn").onclick = () => {
    const r = RECIPES[+(B.pick || "").split(":")[1]], d = cur(); if (!r) return;
    for (const n of r.need) {
      for (const list of ["stash", "bag"]) { const i = d[list].findIndex((x) => info(x).name === n); if (i >= 0) { const k = d[list][i].k; d[list].splice(i, 1); for (const s in d.placed) if (d.placed[s] === k) delete d.placed[s]; break; } }
    }
    d.stash.push({ k: uid(), made: true, name: r.make, icon: r.icon, furn: !!r.furn, line: r.line, state: "멀쩡함" });
    d.log.unshift({ at: stamp(), text: r.line }); B.pick = null; save(d); D().toast(`${josa(r.make, "을", "를")} 만들었습니다.`);
  };
  $("#bkDrop").onclick = () => {
    const d = cur(), [kind, k] = (B.pick || "").split(":"), i = kind === "bag" ? d.bag.findIndex((x) => x.k === k) : -1;
    if (i >= 0) { const [it] = d.bag.splice(i, 1); d.stash.push(it); d.log.unshift({ at: stamp(), text: `${josa(info(it).name, "을", "를")} 벙커에 두었습니다.` }); }
    else { const n = d.bag.length; d.stash.push(...d.bag); d.bag = []; d.log.unshift({ at: stamp(), text: `벙커로 돌아와 배낭에서 ${n}개를 내려놓았습니다.` }); }
    B.pick = null; save(d);
  };
}

/* ───── 시작·정지 ───── */
export function start() {
  const { db, doc, onSnapshot } = D().S.fb, u = D().S.user;
  stop();
  B.unsub = onSnapshot(doc(db, "bunkers", u.uid), (s) => { B.data = s.exists() ? { ...empty(), ...s.data() } : empty(); render(); }, () => {});
}
export function stop() { if (B.unsub) B.unsub(); B.unsub = null; B.data = null; B.sel = null; }
