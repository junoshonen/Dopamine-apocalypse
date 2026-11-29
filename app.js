import { firebaseConfig, OWNER_EMAIL } from "./firebase-config.js?v=1130015429";
import { DEFAULT_CHRONICLE } from "./default-data.js?v=1130015429";
import * as EX from "./explore.js?v=1130015429";

const FB = "https://www.gstatic.com/firebasejs/10.12.2/";
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const fmt = (ts) => {
  const d = ts?.toDate ? ts.toDate() : ts ? new Date(ts) : null;
  if (!d) return "방금";
  return d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
};

const PICK = { agenda: new Set(), meetings: new Set(), decisions: new Set(), scribbles: new Set() };
const S = {
  fb: null, user: null, admin: false, chronicle: normalize(clone(DEFAULT_CHRONICLE)), chronicleSaved: false,
  scribbles: [], posts: [], sub: "scribble", agenda: [], meetings: [], decisions: [], agF: "open", mt: "agenda", mtSel: null, users: [], botlog: [], admins: new Set(), filter: "all", sel: null, unsubs: []
};

const myName = () => S.profile?.nick || S.user?.displayName || S.user?.email || "";
function normalize(c) {
  const d = DEFAULT_CHRONICLE;
  for (const k of Object.keys(d)) if (c[k] === undefined) c[k] = clone(d[k]);
  c.world = { ...clone(d.world), ...(c.world || {}) };
  return c;
}

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("on"), 3200);
}

/* ───── 장면 ───── */
function drawScene() {
  const r = (x, y, w, h, c, o) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"${o ? ` opacity="${o}"` : ""}/>`;
  let s = "";
  const sky = [["#18191c", 0, 14], ["#1f2024", 14, 10], ["#2a2a2f", 24, 9], ["#3a3437", 33, 7], ["#57403a", 40, 6], ["#7a4e3a", 46, 4], ["#a2603d", 50, 4]];
  for (const [c, y, h] of sky) s += r(0, y, 192, h, c);
  for (const [x, y] of [[8, 3], [33, 9], [61, 4], [92, 11], [131, 5], [163, 8], [181, 2], [48, 19], [176, 18]]) s += r(x, y, 1, 1, "#e9e9e9");
  // 해
  [10, 10, 10, 9, 9, 8, 7, 6, 4].forEach((half, i) => s += r(152 - half, 53 - i, half * 2, 1, i > 4 ? "#ffd27a" : "#ffb35c"));
  // 바다
  s += r(0, 54, 192, 3, "#4a4446") + r(0, 57, 192, 4, "#3a3a3e") + r(0, 61, 192, 5, "#2f3034");
  for (const [x, y, w] of [[140, 55, 22], [144, 57, 14], [147, 59, 8], [149, 62, 4], [20, 58, 6], [70, 60, 5], [100, 56, 7]]) s += r(x, y, w, 1, x > 130 ? "#ffb35c" : "#6b6c72", x > 130 ? .8 : .7);
  // 땅
  s += r(0, 66, 192, 14, "#38393d") + r(0, 66, 192, 1, "#5a5b61");
  for (let x = 0; x < 192; x += 16) s += r(x, 71 + (x / 16 % 2) * 4, 9, 1, "#2c2d30");
  // 고가 다리
  s += r(0, 4, 192, 7, "#55575d") + r(0, 4, 192, 1, "#7b7d84") + r(0, 11, 192, 3, "#3b3c41") + r(0, 14, 192, 1, "#26272a");
  for (let x = 0; x < 192; x += 12) s += r(x, 6, 1, 4, "#45474c");
  for (const px of [16, 112]) {
    s += r(px, 15, 12, 51, "#4b4d52") + r(px, 15, 2, 51, "#6a6c72") + r(px + 10, 15, 2, 51, "#36373b") + r(px - 2, 15, 16, 3, "#3b3c41");
    for (let y = 40; y < 46; y += 2) for (let x = 0; x < 12; x += 4) s += r(px + x + ((y / 2) % 2) * 2, y, 2, 2, y % 4 ? "#e9e9e9" : "#1c1d20");
    s += r(px - 6, 66, 24, 2, "#2a2b2e", .8);
  }
  // DJ 부스
  s += r(38, 58, 22, 7, "#26272a") + r(38, 58, 22, 1, "#8b8d93") + r(32, 52, 6, 14, "#1f2023") + r(60, 52, 6, 14, "#1f2023");
  for (const x of [33, 61]) s += r(x + 1, 54, 2, 2, "#8b8d93") + r(x + 1, 59, 3, 3, "#8b8d93");
  s += person(47, 51, "#e9e9e9");
  // 불씨
  s += r(80, 64, 10, 2, "#1c1d20") + r(81, 61, 8, 3, "#55575d") + r(82, 66, 1, 2, "#1c1d20") + r(87, 66, 1, 2, "#1c1d20");
  s += `<g class="f1">${r(83, 55, 4, 6, "#ff7a3d") + r(82, 58, 6, 3, "#ff7a3d") + r(84, 56, 2, 4, "#ffd27a")}</g>`;
  s += `<g class="f2">${r(84, 54, 3, 7, "#ff7a3d") + r(82, 57, 6, 4, "#ff7a3d") + r(84, 57, 2, 3, "#ffd27a")}</g>`;
  s += r(74, 52, 22, 16, "#ff7a3d", .08) + r(70, 56, 30, 10, "#ff7a3d", .07);
  // 솥
  s += r(93, 60, 8, 5, "#2a2b2e") + r(92, 60, 10, 1, "#8b8d93") + r(95, 66, 4, 1, "#ff7a3d", .7) + r(96, 57, 1, 2, "#a6a8ae", .6) + r(98, 55, 1, 3, "#a6a8ae", .5);
  // 대원들
  for (const [x, c] of [[70, "#d9d9d9"], [75, "#bfc0c4"], [104, "#e9e9e9"], [109, "#bfc0c4"], [126, "#d9d9d9"], [160, "#a6a8ae"]]) s += person(x, 58, c);
  $("#sceneSvg").innerHTML = s;
  function person(x, y, c) {
    return r(x, y, 2, 2, c) + r(x - 1, y + 2, 4, 4, c) + r(x - 1, y + 6, 1, 2, c) + r(x + 2, y + 6, 1, 2, c) + r(x - 2, y + 8, 7, 1, "#1c1d20", .6);
  }
}
const scene = $(".scene");
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setInterval(() => scene.classList.toggle("flick"), 380);

/* ───── 탭 ───── */
const VIEWS = ["chronicle", "square", "explore", "roundtable"];
function route() {
  let v = location.hash.slice(1);
  if (v === "minutes" || v === "room") v = "room";
  if (v === "scribble" || v === "room") { S.sub = v; v = "roundtable"; }
  if (v === "agenda" || v === "meeting" || v === "decision") { S.sub = "room"; setMt(v); v = "roundtable"; }
  if (!VIEWS.includes(v)) v = "chronicle";
  if (v === "roundtable" && !S.admin) v = "chronicle";
  for (const b of document.querySelectorAll(".sub")) b.setAttribute("aria-pressed", String(b.dataset.sub === S.sub));
  $("#sub-scribble").hidden = S.sub !== "scribble"; $("#sub-room").hidden = S.sub !== "room";
  for (const x of VIEWS) {
    $("#v-" + x).classList.toggle("on", x === v);
    $("#t-" + x).setAttribute("aria-selected", String(x === v));
  }
  if (v === "explore") EX.render();
}
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => { location.hash = b.dataset.view; }));
addEventListener("hashchange", route);
document.querySelectorAll(".sub").forEach((b) => b.addEventListener("click", () => { location.hash = b.dataset.sub; }));

/* ───── 머리: 로그인 ───── */
function renderAuth() {
  const a = $("#auth");
  if (!S.fb) { a.innerHTML = `<button class="btn sm" disabled title="Firebase 설정 전입니다">구글로 입장</button>`; return; }
  if (!S.user) { a.innerHTML = `<button class="btn sm" id="login">구글로 입장</button>`; $("#login").onclick = login; return; }
  const u = S.user;
  a.innerHTML = `<div class="me">${u.photoURL ? `<img src="${esc(u.photoURL)}" alt="">` : ""}<button class="btn sm" id="myProfile" type="button" title="내 프로필">${esc(myName())}</button>${S.admin ? `<span class="badge">관리자</span>` : ""}<button class="btn sm" id="logout">나가기</button></div>`;
  $("#logout").onclick = () => S.fb.signOut(S.fb.auth);
  $("#myProfile").onclick = () => openReg(false);
}
async function login() {
  const { auth, GoogleAuthProvider, signInWithPopup, signInWithRedirect } = S.fb;
  const p = new GoogleAuthProvider();
  try { await signInWithPopup(auth, p); }
  catch (e) {
    if (e.code === "auth/popup-blocked") return signInWithRedirect(auth, p);
    if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") toast("로그인 실패: " + e.code);
  }
}

/* ───── 낙서장 ───── */
const ta = $("#scribbleText");
ta.addEventListener("input", () => {
  $("#count").textContent = `${ta.value.length} / 4000`;
  try { localStorage.setItem("da-draft", ta.value); } catch {}
});
try { ta.value = localStorage.getItem("da-draft") || ""; $("#count").textContent = `${ta.value.length} / 4000`; } catch {}
$("#throwBtn").addEventListener("click", async () => {
  const text = ta.value.trim();
  if (!S.fb) return toast("아직 Firebase 설정 전이라 저장할 곳이 없어요.");
  if (!S.user) return login();
  if (!text) return toast("빈 쪽지는 던질 수 없어요.");
  const { db, addDoc, collection, serverTimestamp } = S.fb;
  $("#throwBtn").disabled = true;
  try {
    await addDoc(collection(db, "scribbles"), {
      uid: S.user.uid, name: myName(), text, processed: false, createdAt: serverTimestamp()
    });
    ta.value = ""; ta.dispatchEvent(new Event("input")); toast("쪽지를 던졌어요.");
  } catch (e) { toast("던지기 실패: " + (e.code || e.message)); }
  $("#throwBtn").disabled = false;
});
document.querySelectorAll(".chip[data-f]").forEach((c) => c.addEventListener("click", () => {
  S.filter = c.dataset.f;
  document.querySelectorAll(".chip[data-f]").forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
  renderNotes();
}));
function renderNotes() {
  const box = $("#notes");
  $("#throwHint").textContent = !S.fb ? "Firebase 설정 전" : "";
  if (!S.fb || !S.admin) {
    $("#nBar").innerHTML = "";
    box.innerHTML = `<div class="parch"><div class="txt">${!S.fb ? "기록소가 아직 문을 열지 않았어요. 관리자가 Firebase를 연결하면 쪽지가 여기에 쌓입니다." : "관리자만 볼 수 있어요."}</div></div>`;
    return;
  }
  const list = S.scribbles.filter((n) => S.filter === "all" || (S.filter === "wait" && !n.processed) || (S.filter === "done" && n.processed) || (S.filter === "mine" && n.uid === S.user.uid));
  if (!list.length) { $("#nBar").innerHTML = ""; box.innerHTML = `<div class="parch"><div class="txt">아직 여기엔 쪽지가 없어요. 첫 낙서를 던져 주세요.</div></div>`; return; }
  bulk("scribbles", "scribbles", list.map((n) => n.id), $("#nBar"), renderNotes);
  box.innerHTML = list.map((n, i) => `<article class="parch" style="transform:rotate(${((i * 37) % 7 - 3) * 0.5}deg)">
      <input type="checkbox" class="pick" data-id="${esc(n.id)}" aria-label="쪽지 선택"${PICK.scribbles.has(n.id) ? " checked" : ""} style="position:absolute;top:12px;right:14px;width:20px;height:20px;accent-color:#3a2914">
      <div class="meta"><b>${esc(n.name)}</b><span>${esc(fmt(n.createdAt))}</span></div>
      <div class="txt">${esc(n.text)}</div>
      ${n.processed ? `<span class="stamp">정리됨</span><div style="height:18px"></div>` : ""}
    </article>`).join("");
  wirePicks(box, "scribbles", renderNotes);
}

/* ───── 광장 ───── */
$("#postBtn").addEventListener("click", async () => {
  const el = $("#postText"), text = el.value.trim();
  if (!S.fb) return toast("아직 Firebase 설정 전이에요.");
  if (!S.user) return login();
  if (!text) return toast("빈 쪽지는 붙일 수 없어요.");
  const { db, addDoc, collection, serverTimestamp } = S.fb;
  $("#postBtn").disabled = true;
  try {
    await addDoc(collection(db, "square"), { uid: S.user.uid, name: myName(), text, createdAt: serverTimestamp() });
    el.value = ""; toast("광장에 붙였어요.");
  } catch (e) { toast("붙이기 실패: " + (e.code || e.message)); }
  $("#postBtn").disabled = false;
});
function renderPosts() {
  const box = $("#posts");
  $("#postHint").textContent = !S.fb ? "Firebase 설정 전" : !S.user ? "붙이려면 구글로 입장하세요" : "";
  if (!S.fb || !S.user) {
    box.innerHTML = `<div class="parch"><div class="txt">${!S.fb ? "광장이 아직 열리지 않았어요. 관리자가 Firebase를 연결하면 대원들의 쪽지가 여기에 붙습니다." : "구글로 입장하면 대원들이 붙인 생각을 읽을 수 있어요."}</div></div>`;
    return;
  }
  if (!S.posts.length) { box.innerHTML = `<div class="parch"><div class="txt">광장이 아직 조용해요. 첫 생각을 붙여 주세요.</div></div>`; return; }
  box.innerHTML = S.posts.map((n, i) => `<article class="parch" style="transform:rotate(${((i * 37) % 7 - 3) * 0.5}deg)">
      ${n.uid === S.user.uid || S.admin ? `<button class="xbtn" data-pdel="${esc(n.id)}" aria-label="쪽지 지우기">X</button>` : ""}
      <div class="meta"><b>${esc(n.name)}</b><span>${esc(fmt(n.createdAt))}</span></div>
      <div class="txt">${esc(n.text)}</div></article>`).join("");
  box.querySelectorAll("[data-pdel]").forEach((b) => b.addEventListener("click", async () => {
    if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "지울까?"; b.style.width = "auto"; return; }
    try { await S.fb.deleteDoc(S.fb.doc(S.fb.db, "square", b.dataset.pdel)); toast("쪽지를 지웠어요."); }
    catch (e) { toast("지우기 실패: " + (e.code || e.message)); }
  }));
}

/* ───── 일대기 ───── */
function renderChronicle() {
  const c = S.chronicle;
  $("#worldLines").innerHTML = `<b style="font-size:19px">${esc(c.world.slogan)}</b><br>` + c.world.lines.map(esc).join(" ");
  $("#rules").innerHTML = c.world.principles.map((p) => `<li><b>${esc(p.t)}</b>${esc(p.d)}</li>`).join("");
  $("#timeline").innerHTML = c.timeline.map((t) => `<li><span class="t">${esc(String(t.date).slice(5).replace("-", "."))}</span><div><span class="s">${esc(t.title)}</span><br><span class="note">${esc(t.text)}${t.by ? ` · ${esc(t.by)}` : ""}</span></div></li>`).join("");
  $("#bases").innerHTML = c.bases.map((b) => `<h2>재건 거점 ${esc(b.no)} <span class="badge" style="font-size:15px;vertical-align:middle">${esc(b.status)}</span></h2>
    <p class="lead">${esc(b.summary)}<br>언제: ${esc(b.when)} · 어디: ${esc(b.where)}</p>
    <div class="win pad"><h3>하루의 흐름</h3><ul class="times">${(b.arc || []).map((a) => `<li><span class="t">${esc(a.time)}</span><div><span class="s">${esc(a.stage)}</span><br><span class="note">${esc(a.text)}</span></div></li>`).join("")}</ul></div>`).join("");
  $("#ideas").innerHTML = c.ideas.map((d) => `<div class="idea"><span class="st">${esc(d.status)}</span><div class="k">${esc(d.cat)}</div><b>${esc(d.name)}</b><div class="note" style="color:var(--ink)">${esc(d.desc)}</div></div>`).join("");
  $("#glossary").innerHTML = c.glossary.map(([a, b]) => `<tr><td><b>${esc(a)}</b></td><td>${esc(b)}</td></tr>`).join("");
  $("#updated").textContent = `마지막 정리 ${c.updated || "-"}${S.chronicleSaved ? "" : " · 처음 자료를 보여 주는 중"}`;
  drawMap(); renderProfile();
}

// 마인드맵: 가운데는 나(로그인한 사람과 연결된 인물), 이어진 사람들이 바깥 고리로 퍼진다
const nameOf = (p) => (p.uid && S.profiles?.[p.uid]?.nick) || p.name;
const realOf = (p) => { const pr = p.uid && S.profiles?.[p.uid]; return pr ? (pr.showReal && pr.real ? pr.real : "") : ""; };
function hub() {
  const crew = S.chronicle.crew;
  if (S.hub && crew.some((p) => p.id === S.hub)) return S.hub;
  if (S.meCrew && crew.some((p) => p.id === S.meCrew)) return S.meCrew;
  return (crew.find((p) => p.core) || crew[0])?.id;
}
function layout(W, H) {
  const crew = S.chronicle.crew, links = S.chronicle.links || [], center = hub();
  const cx = W / 2, cy = H / 2, ring = Math.min(W, H) * 0.3;
  const adj = {};
  for (const l of links) { (adj[l.from] ||= []).push(l.to); (adj[l.to] ||= []).push(l.from); }
  const pos = {};
  if (!center) return pos;
  pos[center] = { x: cx, y: cy, a: -Math.PI / 2, depth: 0 };
  const first = (adj[center] || []).filter((k, i, arr) => arr.indexOf(k) === i && crew.some((p) => p.id === k));
  first.forEach((k, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / Math.max(first.length, 1); pos[k] = { x: cx + ring * Math.cos(a), y: cy + ring * Math.sin(a), a, depth: 1 }; });
  let frontier = first, depth = 1;
  while (frontier.length && depth < 6) {
    const next = [], step = ring * 0.75, spread = Math.max(0.25, 0.9 / depth);
    for (const id of frontier) {
      const kids = (adj[id] || []).filter((k, i, arr) => arr.indexOf(k) === i && !pos[k] && !next.includes(k) && crew.some((p) => p.id === k));
      kids.forEach((k, i) => {
        const base = pos[id], a = base.a + (i - (kids.length - 1) / 2) * spread, d = ring + step * depth;
        pos[k] = { x: cx + d * Math.cos(a), y: cy + d * Math.sin(a), a, depth: depth + 1 };
        next.push(k);
      });
    }
    frontier = next; depth++;
  }
  crew.filter((p) => !pos[p.id]).forEach((p, i) => { pos[p.id] = { x: 60 + i * 100, y: H - 26, a: 0, depth: 9 }; });
  for (const p of Object.values(pos)) { p.x = Math.max(54, Math.min(W - 54, p.x)); p.y = Math.max(26, Math.min(H - 26, p.y)); }
  return pos;
}
function drawMap() {
  const svg = $("#mapSvg"), W = svg.clientWidth, H = svg.clientHeight;
  if (!W || !H) return;
  const pos = layout(W, H), c = S.chronicle;
  let s = "";
  for (const l of c.links || []) {
    const a = pos[l.from], b = pos[l.to]; if (!a || !b) continue;
    const solid = c.crew.find((p) => p.id === l.from)?.core && c.crew.find((p) => p.id === l.to)?.core, hb = hub();
    if (l.from === hb || l.to === hb) s += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#f4f4f2" stroke-width="2" stroke-dasharray="${solid ? "0" : "5 4"}"/>`;
    else {
      // 가운데를 거치지 않는 관계는 바깥으로 휘어 그린다
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, cxm = W / 2, cym = H / 2;
      let vx = mx - cxm, vy = my - cym, L = Math.hypot(vx, vy);
      if (L < 1) { vx = -(b.y - a.y); vy = b.x - a.x; L = Math.hypot(vx, vy) || 1; }
      const bend = Math.min(W, H) * 0.42, qx = mx + vx / L * bend, qy = my + vy / L * bend;
      s += `<path d="M${a.x},${a.y} Q${qx},${qy} ${b.x},${b.y}" fill="none" stroke="#a6a8ae" stroke-width="2" stroke-dasharray="${solid ? "0" : "5 4"}"/>`;
    }
    if (l.label) {
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, w = l.label.length * 13 + 12;
      s += `<rect x="${mx - w / 2}" y="${my - 11}" width="${w}" height="20" fill="#2a2b2f"/><text x="${mx}" y="${my + 4}" fill="#a6a8ae" font-size="13" text-anchor="middle">${esc(l.label)}</text>`;
    }
  }
  for (const p of c.crew) {
    const q = pos[p.id]; if (!q) continue;
    const isHub = p.id === hub(), label = nameOf(p), w = Math.max(84, label.length * 17 + 30) + (isHub ? 16 : 0), h = isHub ? 48 : p.core ? 40 : 32;
    s += `<g class="node${S.sel === p.id ? " sel" : ""}" tabindex="0" role="button" aria-label="${esc(nameOf(p))}" data-id="${esc(p.id)}">
      ${isHub ? `<rect x="${q.x - w / 2 - 6}" y="${q.y - h / 2 - 6}" width="${w + 12}" height="${h + 12}" fill="none" stroke="#a6a8ae" stroke-width="2" stroke-dasharray="3 3"/>` : ""}
      <rect class="box" x="${q.x - w / 2}" y="${q.y - h / 2}" width="${w}" height="${h}" fill="${isHub ? "#f4f4f2" : "#1c1d20"}" stroke="#f4f4f2" stroke-width="${isHub || p.core ? 3 : 2}"/>
      <text x="${q.x}" y="${q.y + 5}" fill="${isHub ? "#1c1d20" : "#f4f4f2"}" font-size="${isHub ? 17 : p.core ? 16 : 14}" font-weight="${isHub || p.core ? 700 : 400}" text-anchor="middle">${esc(label)}</text>
      ${isHub && p.id === S.meCrew ? `<rect x="${q.x + w / 2 - 14}" y="${q.y - h / 2 - 12}" width="28" height="20" fill="#1c1d20" stroke="#f4f4f2" stroke-width="2"/><text x="${q.x + w / 2}" y="${q.y - h / 2 + 3}" fill="#f4f4f2" font-size="12" text-anchor="middle">나</text>` : ""}</g>`;
  }
  svg.innerHTML = s;
  svg.querySelectorAll(".node").forEach((g) => {
    const pick = () => { S.sel = g.dataset.id; S.hub = g.dataset.id; drawMap(); renderProfile(); };
    g.addEventListener("click", pick);
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
  });
}
const mapRO = new ResizeObserver(() => drawMap()); mapRO.observe($("#mapFig"));

function renderProfile() {
  const box = $("#profile"), c = S.chronicle, p = c.crew.find((x) => x.id === (S.sel || hub()));
  if (!p) {
    box.innerHTML = `<h3>생존자 지도</h3><p class="note" style="margin:0">가운데 세 사람이 도파민 아포칼립스를 세웠습니다. 이름을 눌러 그 사람이 폐허에서 살아가는 방식을 보세요.</p>`;
    return;
  }
  const rel = (c.links || []).filter((l) => l.from === p.id || l.to === p.id).map((l) => {
    const o = c.crew.find((x) => x.id === (l.from === p.id ? l.to : l.from));
    return o ? `${nameOf(o)}${l.label ? ` (${l.label})` : ""}` : "";
  }).filter(Boolean);
  const v = (x) => x ? esc(x) : `<span class="empty">아직 비어 있음</span>`;
  const back = S.meCrew && hub() !== S.meCrew ? `<div class="row" style="margin-top:0"><button class="btn sm" id="toMe" type="button">나를 가운데로</button></div>` : "";
  box.innerHTML = back + `<h3>${esc(nameOf(p))}${p.core ? ` <span class="badge">창립</span>` : ""}${p.id === S.meCrew ? ` <span class="badge">나</span>` : ""}</h3>
    <dl class="profile" style="margin:0">${realOf(p) ? `<dt>본명</dt><dd>${esc(realOf(p))}</dd>` : ""}<dt>역할</dt><dd>${v(p.role)}</dd><dt>서사</dt><dd>${v(p.story)}</dd>
    <dt>특징</dt><dd>${p.traits?.length ? p.traits.map(esc).join(" · ") : v("")}</dd><dt>이어진 사람</dt><dd>${rel.length ? rel.map(esc).join(", ") : v("")}</dd>${p.source ? `<dt>출처</dt><dd class="note">${esc(p.source)}</dd>` : ""}</dl>
    ${S.admin ? `<details class="edit" style="margin-top:16px"><summary class="btn sm" style="display:inline-block">고치기</summary>
      <label for="pRole">역할</label><input id="pRole" value="${esc(p.role)}">
      <label for="pStory">서사</label><textarea id="pStory">${esc(p.story)}</textarea>
      <label for="pTraits">특징 (쉼표로 구분)</label><input id="pTraits" value="${esc((p.traits || []).join(", "))}">
      <div class="row"><button class="btn sm" id="pSave" type="button">저장</button></div>
      <h3 style="margin-top:20px">이어진 생존자 추가</h3>
      <label for="nName">이름</label><input id="nName" placeholder="새 생존자 이름">
      <label for="nRel">관계</label><input id="nRel" placeholder="예) 고등학교 동창, 기록병">
      <div class="row"><button class="btn sm" id="nAdd" type="button">지도에 추가</button>${p.core ? "" : `<button class="btn sm" id="pDel" type="button">이 사람 지우기</button>`}</div></details>` : ""}`;
  const tm = $("#toMe"); if (tm) tm.onclick = () => { S.hub = S.meCrew; S.sel = S.meCrew; drawMap(); renderProfile(); };
  if (!S.admin) return;
  $("#pSave").onclick = () => {
    p.role = $("#pRole").value.trim(); p.story = $("#pStory").value.trim();
    p.traits = $("#pTraits").value.split(",").map((x) => x.trim()).filter(Boolean);
    saveChronicle("인물을 저장했어요.");
  };
  $("#nAdd").onclick = () => {
    const name = $("#nName").value.trim(); if (!name) return toast("이름을 적어 주세요.");
    const id = "p" + Date.now().toString(36);
    c.crew.push({ id, name, core: false, role: "", story: "", traits: [] });
    (c.links ||= []).push({ from: p.id, to: id, label: $("#nRel").value.trim() });
    S.sel = id; saveChronicle(`${name} 님을 지도에 추가했어요.`);
  };
  const del = $("#pDel");
  if (del) del.onclick = () => {
    if (del.dataset.armed !== "1") { del.dataset.armed = "1"; del.textContent = "정말 지울까?"; return; }
    c.crew = c.crew.filter((x) => x.id !== p.id); c.links = (c.links || []).filter((l) => l.from !== p.id && l.to !== p.id);
    S.sel = null; saveChronicle("지도에서 지웠어요.");
  };
}
async function saveChronicle(msg) {
  S.chronicle.updated = today();
  renderChronicle();
  if (!S.fb || !S.admin) return toast("관리자만 저장할 수 있어요.");
  try { await S.fb.setDoc(S.fb.doc(S.fb.db, "chronicle", "main"), S.chronicle); toast(msg); }
  catch (e) { toast("저장 실패: " + (e.code || e.message)); }
}

/* ───── 원탁 > 회의실: 안건 · 회의록 · 의결 사항 ───── */
const AG_OPEN = ["대기", "논의 중", "보류"];

function setMt(t) {
  S.mt = t;
  document.querySelectorAll(".mt").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mt === t)));
  for (const x of ["agenda", "meeting", "decision"]) $("#mt-" + x).hidden = x !== t;
}
document.querySelectorAll(".mt").forEach((b) => b.addEventListener("click", () => setMt(b.dataset.mt)));
document.querySelectorAll(".ag").forEach((b) => b.addEventListener("click", () => {
  S.agF = b.dataset.ag; document.querySelectorAll(".ag").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); renderAgenda();
}));

// 체크박스 묶음 관리: 목록, 전체 선택, 선택 삭제
function bulk(kind, col, ids, bar, rerender, label) {
  const set = PICK[kind];
  for (const id of [...set]) if (!ids.includes(id)) set.delete(id);
  const all = ids.length && ids.every((id) => set.has(id));
  bar.innerHTML = `<label class="note" style="display:flex;gap:8px;align-items:center"><input type="checkbox" class="pickall"${all ? " checked" : ""}${ids.length ? "" : " disabled"}> 전체 선택</label>
    <span class="note">${set.size}개 선택</span><button class="btn sm bdel" type="button"${set.size ? "" : " disabled"}>선택 삭제</button>${label || ""}`;
  bar.querySelector(".pickall").onchange = (e) => { ids.forEach((id) => e.target.checked ? set.add(id) : set.delete(id)); rerender(); };
  const del = bar.querySelector(".bdel");
  del.onclick = async () => {
    if (del.dataset.armed !== "1") { del.dataset.armed = "1"; del.textContent = `${set.size}개 지울까?`; return; }
    const { db, doc, writeBatch } = S.fb, b = writeBatch(db);
    for (const id of set) b.delete(doc(db, col, id));
    try { await b.commit(); toast(`${set.size}개를 지웠어요.`); set.clear(); if (kind === "meetings") S.mtSel = PICK.meetings.has(S.mtSel) ? null : S.mtSel; rerender(); }
    catch (e) { toast("삭제 실패: " + e.code); }
  };
}
function wirePicks(box, kind, rerender) {
  box.querySelectorAll(`input.pick`).forEach((c) => c.addEventListener("change", () => { c.checked ? PICK[kind].add(c.dataset.id) : PICK[kind].delete(c.dataset.id); rerender(); }));
}

function renderAgenda() {
  if (!S.admin) return;
  const list = S.agenda.filter((a) => S.agF === "all" || (S.agF === "open" ? AG_OPEN.includes(a.status || "대기") : a.status === "의결"));
  const set = PICK.agenda;
  bulk("agenda", "agenda", list.map((a) => a.id), $("#agBar"), renderAgenda,
    `<button class="btn sm" id="agHold" type="button"${set.size ? "" : " disabled"}>선택 보류</button><button class="btn sm" id="agBack" type="button"${set.size ? "" : " disabled"}>선택 되살리기</button>`);
  $("#agenda").innerHTML = list.length ? list.map((a) => `<li>
      <input type="checkbox" class="pick" id="ag-${esc(a.id)}" data-id="${esc(a.id)}"${set.has(a.id) ? " checked" : ""}>
      <label for="ag-${esc(a.id)}"><b>${esc(a.title)}</b> <span class="badge">${esc(a.status || "대기")}</span>${a.desc ? `<br><span class="note">${esc(a.desc)}</span>` : ""}<br><span class="note">${esc(a.from || "직접")} · ${esc(fmt(a.createdAt))}</span></label></li>`).join("")
    : `<li class="note">${S.agF === "open" ? "열린 안건이 없어요. 낙서장에 던지면 Claude가 안건으로 올려요." : "없어요."}</li>`;
  const open = [...set].filter((id) => S.agenda.find((a) => a.id === id && a.status !== "의결"));
  $("#startMeeting").disabled = !open.length;
  $("#startMeeting").textContent = open.length ? `체크한 안건 ${open.length}개로 회의 진행` : "회의 진행";
  wirePicks($("#agenda"), "agenda", renderAgenda);
  const setStatus = async (st) => {
    const { db, doc, writeBatch } = S.fb, b = writeBatch(db);
    for (const id of set) b.update(doc(db, "agenda", id), { status: st });
    try { await b.commit(); set.clear(); toast(st === "보류" ? "보류했어요." : "되살렸어요."); } catch (e) { toast("실패: " + e.code); }
  };
  $("#agHold").onclick = () => setStatus("보류");
  $("#agBack").onclick = () => setStatus("대기");
}
$("#agAdd").addEventListener("click", async () => {
  const t = $("#agTitle").value.trim(); if (!t) return toast("안건을 적어 주세요.");
  const { db, addDoc, collection, serverTimestamp } = S.fb;
  try { await addDoc(collection(db, "agenda"), { title: t, desc: $("#agDesc").value.trim(), status: "대기", from: "직접 · " + myName(), createdAt: serverTimestamp() }); $("#agTitle").value = ""; $("#agDesc").value = ""; toast("안건을 올렸어요."); }
  catch (e) { toast("실패: " + e.code); }
});
$("#startMeeting").addEventListener("click", async () => {
  const picked = S.agenda.filter((a) => PICK.agenda.has(a.id) && a.status !== "의결"); if (!picked.length) return;
  const { db, doc, collection, writeBatch, serverTimestamp } = S.fb, b = writeBatch(db), ref = doc(collection(db, "meetings"));
  b.set(ref, { title: `${today()} 회의`, date: today(), agenda: picked.map((a) => ({ id: a.id, title: a.title, desc: a.desc || "" })), notes: "", status: "진행 중", by: myName(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  for (const a of picked) b.update(doc(db, "agenda", a.id), { status: "논의 중" });
  S.mtSel = ref.id;
  try { await b.commit(); PICK.agenda.clear(); setMt("meeting"); renderMeetings(); renderAgenda(); toast("회의를 열었어요."); } catch (e) { toast("실패: " + e.code); }
});

function renderMeetings() {
  if (!S.admin) return;
  const set = PICK.meetings;
  bulk("meetings", "meetings", S.meetings.map((m) => m.id), $("#mtBar"), renderMeetings);
  $("#mtList").innerHTML = S.meetings.length ? S.meetings.map((m) => `<li style="display:flex;gap:8px;align-items:center"><input type="checkbox" class="pick" data-id="${esc(m.id)}" aria-label="${esc(m.title)} 선택"${set.has(m.id) ? " checked" : ""} style="width:20px;height:20px;accent-color:#f4f4f2;flex:none"><button aria-current="${S.mtSel === m.id}" data-open="${esc(m.id)}">${esc(m.title)}<small>${esc(m.status)} · 안건 ${(m.agenda || []).length}개</small></button></li>`).join("")
    : `<li class="note" style="padding:10px 0">아직 회의가 없어요. 안건 탭에서 안건을 체크하고 회의 진행을 누르세요.</li>`;
  wirePicks($("#mtList"), "meetings", renderMeetings);
  $("#mtList").querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => { S.mtSel = b.dataset.open; renderMeetings(); }));
  const m = S.meetings.find((x) => x.id === S.mtSel), ed = $("#mtEditor");
  if (!m) { ed.innerHTML = `<p class="note" style="margin:0">왼쪽에서 회의를 고르세요.</p>`; ed.dataset.id = ""; return; }
  if (ed.dataset.id === m.id && ed.dataset.dirty === "1") return; // 쓰는 중에는 덮어쓰지 않는다
  ed.dataset.id = m.id; ed.dataset.dirty = "";
  const locked = m.status !== "진행 중";
  ed.innerHTML = `<label class="note" for="mtTitle">회의 이름</label><input id="mtTitle" value="${esc(m.title)}"${locked ? " disabled" : ""} style="width:100%;background:#111214;border:2px solid var(--mid);padding:8px 10px;font-size:16px">
    <h3 style="margin-top:16px">안건 <span class="badge" style="font-size:13px">${esc(m.status)}</span></h3>
    <ol class="mtag">${(m.agenda || []).map((a) => `<li><b>${esc(a.title)}</b>${a.desc ? ` <span class="note">${esc(a.desc)}</span>` : ""}</li>`).join("")}</ol>
    <label class="note" for="mtNotes">회의 기록 · 결정된 건 "결정: …"으로 적으면 의결 때 바로 올라가요</label>
    <textarea id="mtNotes"${locked ? " disabled" : ""} placeholder="1. #001 날짜&#10;- 석진: 12/20이 물때 좋음&#10;결정: #001은 12월 20일(토)">${esc(m.notes)}</textarea>
    <div class="row">${locked ? `<span class="note">${m.status === "의결 요청" ? "의결 요청됨. Claude가 새벽에 정리해요." : "의결이 끝난 회의예요."}</span>` : `<button class="btn" id="mtSave" type="button">저장</button><button class="btn" id="mtDecide" type="button">의결</button>`}</div>`;
  ed.querySelectorAll("input,textarea").forEach((x) => x.addEventListener("input", () => { ed.dataset.dirty = "1"; }));
  if (locked) return;
  const title = () => $("#mtTitle").value.trim() || m.title;
  $("#mtSave").onclick = async () => {
    const { db, doc, updateDoc, serverTimestamp } = S.fb;
    try { await updateDoc(doc(db, "meetings", m.id), { title: title(), notes: $("#mtNotes").value, updatedAt: serverTimestamp() }); ed.dataset.dirty = ""; toast("회의록을 저장했어요."); }
    catch (e) { toast("저장 실패: " + e.code); }
  };
  $("#mtDecide").onclick = async () => {
    const b0 = $("#mtDecide");
    if (b0.dataset.armed !== "1") { b0.dataset.armed = "1"; b0.textContent = "의결하고 닫을까?"; return; }
    const notes = $("#mtNotes").value, re = /^[-*•\d.\s]*(결정|의결|확정)\s*[:：]\s*/;
    const lines = notes.split("\n").map((l) => l.trim()).filter((l) => re.test(l)).map((l) => l.replace(re, "")).filter(Boolean);
    const { db, doc, collection, writeBatch, serverTimestamp } = S.fb, b = writeBatch(db);
    for (const t of lines) b.set(doc(collection(db, "decisions")), { text: t, meeting: m.id, meetingTitle: title(), date: m.date || today(), by: "회의록 표시", createdAt: serverTimestamp() });
    b.update(doc(db, "meetings", m.id), { title: title(), notes, status: "의결 요청", quick: lines, updatedAt: serverTimestamp() });
    try { await b.commit(); ed.dataset.dirty = ""; toast(lines.length ? `의결 사항에 ${lines.length}건 올렸어요. 나머지는 Claude가 정리해요.` : "의결 요청했어요. Claude가 새벽에 의결 사항을 정리해요."); }
    catch (e) { toast("의결 실패: " + e.code); }
  };
}

function renderDecisions() {
  if (!S.admin) return;
  const set = PICK.decisions, pend = S.meetings.filter((m) => m.status === "의결 요청").length;
  $("#decPending").textContent = pend ? `Claude 정리를 기다리는 회의 ${pend}건 · 매일 새벽 5시쯤 정리돼요` : "";
  bulk("decisions", "decisions", S.decisions.map((d) => d.id), $("#decBar"), renderDecisions);
  $("#decisions").innerHTML = S.decisions.length ? S.decisions.map((d) => `<li>
      <input type="checkbox" class="pick" id="dc-${esc(d.id)}" data-id="${esc(d.id)}"${set.has(d.id) ? " checked" : ""}>
      <label for="dc-${esc(d.id)}"><b>${esc(d.text)}</b><br><span class="note">${esc(d.date || "")} · ${esc(d.meetingTitle || "")}${d.agendaTitle ? " · 안건: " + esc(d.agendaTitle) : ""} · ${esc(d.by || "")}</span></label></li>`).join("")
    : `<li class="note">아직 의결된 게 없어요.</li>`;
  wirePicks($("#decisions"), "decisions", renderDecisions);
}

function renderUsers() {
  if (!S.admin) return;
  const owner = (u) => (u.email || "").toLowerCase() === OWNER_EMAIL.toLowerCase();
  $("#users").innerHTML = S.users.length ? S.users.map((u) => {
    const on = owner(u) || S.admins.has(u.id);
    return `<li><b>${esc(u.nick || u.name || "이름 없음")}</b>${u.nick && u.name ? ` <span class="note">(${esc(u.name)})</span>` : ""}<span class="note">${esc(u.email)}</span><span class="sp"></span>${owner(u) ? `<span class="badge">최고 관리자</span>` : `<button class="btn sm" data-uid="${esc(u.id)}" data-on="${on ? 1 : 0}">${on ? "관리자 해제" : "관리자로 임명"}</button>`}</li>`;
  }).join("") : `<li class="note">아직 로그인한 사람이 없어요.</li>`;
  $("#users").querySelectorAll("[data-uid]").forEach((b) => b.addEventListener("click", async () => {
    const { db, doc, setDoc, deleteDoc, serverTimestamp } = S.fb, u = S.users.find((x) => x.id === b.dataset.uid);
    try {
      if (b.dataset.on === "1") { await deleteDoc(doc(db, "admins", u.id)); toast(`${u.name} 님의 관리자 권한을 거뒀어요.`); }
      else { await setDoc(doc(db, "admins", u.id), { name: u.name || "", email: u.email || "", by: S.user.email, at: serverTimestamp() }); toast(`${u.name} 님을 관리자로 임명했어요.`); }
    } catch (e) { toast("실패: " + (e.code || e.message)); }
  }));
}

function renderBotlog() {
  if (!S.admin) return;
  const box = $("#botlog");
  box.innerHTML = S.botlog.length ? S.botlog.map((l) => `<li style="display:block"><b>${esc(fmt(l.at))}</b> <span class="note">${esc((l.changed || []).join(", ") || "바뀐 것 없음")}</span>${l.undone ? ` <span class="badge">되돌림</span>` : ""}
      <div>${esc(l.summary || "")}</div>${l.sources?.length ? `<div class="note">읽은 것: ${esc(l.sources.join(", "))}</div>` : ""}
      ${l.before && !l.undone ? `<div class="row" style="margin-top:6px"><button class="btn sm" data-undo="${esc(l.id)}" type="button">일대기 되돌리기</button></div>` : ""}</li>`).join("")
    : `<li class="note">아직 자동 정리 기록이 없어요.</li>`;
  box.querySelectorAll("[data-undo]").forEach((b) => b.addEventListener("click", async () => {
    if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "이 정리 전으로 되돌릴까?"; return; }
    const l = S.botlog.find((x) => x.id === b.dataset.undo), { db, doc, writeBatch } = S.fb, w = writeBatch(db);
    try {
      w.set(doc(db, "chronicle", "main"), JSON.parse(l.before));
      w.update(doc(db, "botlog", l.id), { undone: true });
      await w.commit(); toast("일대기를 되돌렸어요.");
    } catch (e) { toast("되돌리기 실패: " + (e.code || e.message)); }
  }));
}

/* ───── 생존자 등록 (닉네임) ───── */
function openReg(first) {
  const d = $("#reg"), pr = S.profile || {};
  $("#regTitle").textContent = first ? "생존자 등록" : "내 프로필";
  $("#regNick").value = pr.nick || ""; $("#regReal").value = S.myReal || pr.real || ""; $("#regShow").checked = !!pr.showReal;
  $("#regClose").hidden = first; $("#regMsg").textContent = "";
  d.dataset.first = first ? "1" : ""; d.showModal(); $("#regNick").focus();
}
$("#reg").addEventListener("cancel", (e) => { if ($("#reg").dataset.first) e.preventDefault(); });
$("#regClose").addEventListener("click", () => $("#reg").close());
$("#regSave").addEventListener("click", async () => {
  const nick = $("#regNick").value.trim(), real = $("#regReal").value.trim(), showReal = $("#regShow").checked;
  if (!nick) return ($("#regMsg").textContent = "닉네임을 정해 주세요.");
  if (nick.length > 16) return ($("#regMsg").textContent = "닉네임은 16자까지예요.");
  const { db, doc, setDoc, serverTimestamp } = S.fb;
  try {
    // 본명은 보여 주기를 켰을 때만 공개 프로필에 쓰고, 아니면 본인·관리자만 보는 곳에 둔다
    await setDoc(doc(db, "profiles", S.user.uid), { nick, real: showReal ? real : "", showReal: showReal && !!real, updatedAt: serverTimestamp() });
    await setDoc(doc(db, "users", S.user.uid), { nick, realName: real }, { merge: true }).catch(() => {});
    S.myReal = real;
    S.profile = { nick, real, showReal: showReal && !!real }; $("#reg").close(); renderAuth(); drawMap(); renderProfile();
    toast(`${nick} 님, 생존자 네트워크에 등록됐어요.`);
  } catch (e) { $("#regMsg").textContent = "저장 실패: " + (e.code || e.message); }
});

/* ───── 새 버전 알림 ───── */
{
  const mine = (document.querySelector('script[src^="app.js"]')?.getAttribute("src").split("v=")[1]) || "";
  const check = async () => {
    try {
      const v = (await (await fetch("version.txt?t=" + Date.now(), { cache: "no-store" })).text()).trim();
      if (v && mine && v !== mine) {
        // 아무것도 쓰는 중이 아니면 바로 새로고침 (Daily Anatomy처럼), 쓰는 중이면 안내만
        const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "") || $("#mtEditor")?.dataset.dirty === "1" || document.querySelector("dialog[open]");
        if (!typing) return location.reload();
        if ($("#newVer")) return;
        const b = document.createElement("div");
        b.id = "newVer"; b.className = "toast win on"; b.style.bottom = "70px";
        b.innerHTML = `사이트가 업데이트됐어요. <button class="btn sm" type="button">새로고침</button>`;
        b.querySelector("button").onclick = () => location.reload();
        document.body.appendChild(b);
      }
    } catch {}
  };
  setInterval(check, 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
}

/* ───── 설명서 ───── */
const guide = $("#guide");
$("#openGuide").addEventListener("click", () => guide.showModal());
$("#closeGuide").addEventListener("click", () => guide.close());
guide.addEventListener("click", (e) => { if (e.target === guide) guide.close(); });
document.querySelectorAll(".ptab").forEach((t) => t.addEventListener("click", () => {
  document.querySelectorAll(".ptab").forEach((x) => x.setAttribute("aria-selected", String(x === t)));
  document.querySelectorAll("[data-gp]").forEach((p) => { p.hidden = p.dataset.gp !== t.dataset.g; });
}));

/* ───── Firebase ───── */
function stopAll() { S.unsubs.forEach((u) => u()); S.unsubs = []; }
async function boot() {
  window.DA = { S, toast, esc, fmt, login }; EX.wire();
  drawScene(); route(); renderAuth(); renderNotes(); renderPosts(); renderChronicle();
  if (!firebaseConfig) return;
  try {
    const [app, auth, fs] = await Promise.all([import(FB + "firebase-app.js"), import(FB + "firebase-auth.js"), import(FB + "firebase-firestore.js")]);
    const a = app.initializeApp(firebaseConfig);
    S.fb = { ...auth, ...fs, auth: auth.getAuth(a), db: fs.getFirestore(a) };
  } catch (e) { console.error(e); toast("Firebase를 불러오지 못했어요."); return; }
  const { db, auth, onAuthStateChanged, onSnapshot, doc, collection, query, orderBy, limit, setDoc, serverTimestamp } = S.fb;
  onSnapshot(collection(db, "profiles"), (q) => { S.profiles = Object.fromEntries(q.docs.map((d) => [d.id, d.data()])); drawMap(); renderProfile(); }, () => {});
  onSnapshot(doc(db, "chronicle", "main"), (d) => {
    S.chronicleSaved = d.exists();
    if (d.exists()) S.chronicle = normalize(d.data());
    renderChronicle();
  }, () => {});
  renderAuth();
  onAuthStateChanged(auth, async (u) => {
    stopAll(); S.user = u; S.profile = null; S.admin = false; S.meCrew = null; S.hub = null; S.botlog = []; S.scribbles = []; S.posts = []; S.agenda = []; S.meetings = []; S.decisions = []; S.users = []; S.admins = new Set();
    document.body.classList.remove("is-admin");
    renderAuth(); renderNotes(); renderPosts(); renderChronicle(); route();
    EX.stop(); EX.render();
    if (!u) return;
    EX.start(); EX.render();
    setDoc(doc(db, "users", u.uid), { name: u.displayName || "", email: u.email || "", photo: u.photoURL || "", lastSeen: serverTimestamp() }, { merge: true }).catch(() => {});
    S.fb.getDoc(doc(db, "profiles", u.uid)).then((d) => {
      S.profile = d.exists() ? d.data() : null; renderAuth();
      if (!S.profile?.nick) openReg(true);
    }).catch(() => {});
    S.fb.getDoc(doc(db, "users", u.uid)).then((d) => { S.meCrew = d.data()?.crewId || null; S.myReal = d.data()?.realName || ""; S.hub = null; S.sel = null; drawMap(); renderProfile(); }).catch(() => {});
    S.unsubs.push(onSnapshot(query(collection(db, "square"), orderBy("createdAt", "desc"), limit(300)), (q) => {
      S.posts = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderPosts();
    }, (e) => toast("광장을 불러오지 못했어요: " + e.code)));
    const isOwner = (u.email || "").toLowerCase() === OWNER_EMAIL.toLowerCase() && u.emailVerified;
    const setAdmin = (on) => {
      if (on === S.admin) return;
      S.admin = on; document.body.classList.toggle("is-admin", on);
      renderAuth(); renderNotes(); renderPosts(); renderChronicle(); route();
      if (on) startAdmin();
      EX.admin(on);
    };
    if (isOwner) setAdmin(true);
    else S.unsubs.push(onSnapshot(doc(db, "admins", u.uid), (d) => setAdmin(d.exists()), () => setAdmin(false)));
  });
  function startAdmin() {
    S.unsubs.push(onSnapshot(query(collection(db, "scribbles"), orderBy("createdAt", "desc"), limit(400)), (q) => {
      S.scribbles = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderNotes();
    }, (e) => toast("낙서를 불러오지 못했어요: " + e.code)));
    S.unsubs.push(onSnapshot(query(collection(db, "agenda"), orderBy("createdAt", "desc")), (q) => { S.agenda = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderAgenda(); }, (e) => toast("안건을 불러오지 못했어요: " + e.code)));
    S.unsubs.push(onSnapshot(query(collection(db, "meetings"), orderBy("createdAt", "desc")), (q) => { S.meetings = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderMeetings(); renderDecisions(); }, (e) => toast("회의록을 불러오지 못했어요: " + e.code)));
    S.unsubs.push(onSnapshot(query(collection(db, "decisions"), orderBy("createdAt", "desc")), (q) => { S.decisions = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderDecisions(); }, () => {}));
    S.unsubs.push(onSnapshot(collection(db, "users"), (q) => { S.users = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderUsers(); }));
    S.unsubs.push(onSnapshot(collection(db, "admins"), (q) => { S.admins = new Set(q.docs.map((d) => d.id)); renderUsers(); }));
    S.unsubs.push(onSnapshot(query(collection(db, "botlog"), orderBy("at", "desc"), limit(15)), (q) => { S.botlog = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderBotlog(); }, () => {}));
    renderAgenda(); renderMeetings(); renderDecisions(); renderUsers(); renderBotlog();
  }
}
boot();
