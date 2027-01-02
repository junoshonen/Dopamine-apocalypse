import { firebaseConfig, OWNER_EMAIL } from "./firebase-config.js?v=0103004324";
import { DEFAULT_CHRONICLE } from "./default-data.js?v=0103004324";
import * as SO from "./social.js?v=0103004324";
import * as EX from "./explore.js?v=0103004324";
import * as BK from "./bunker.js?v=0103004324";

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
const S = { bans: new Set(), profilesAll: {}, addr: {},
  fb: null, user: null, admin: false, chronicle: normalize(clone(DEFAULT_CHRONICLE)), chronicleSaved: false,
  scribbles: [], posts: [], plans: [], plSel: null, sub: "scribble", agenda: [], meetings: [], decisions: [], agF: "open", mt: "agenda", mtSel: null, users: [], botlog: [], admins: new Set(), filter: "all", sel: null, unsubs: []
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
  s += `<g class="f1">${r(83, 55, 4, 6, "#5F9B45") + r(82, 58, 6, 3, "#5F9B45") + r(84, 56, 2, 4, "#ffd27a")}</g>`;
  s += `<g class="f2">${r(84, 54, 3, 7, "#5F9B45") + r(82, 57, 6, 4, "#5F9B45") + r(84, 57, 2, 3, "#ffd27a")}</g>`;
  s += r(74, 52, 22, 16, "#5F9B45", .08) + r(70, 56, 30, 10, "#5F9B45", .07);
  // 솥
  s += r(93, 60, 8, 5, "#2a2b2e") + r(92, 60, 10, 1, "#8b8d93") + r(95, 66, 4, 1, "#5F9B45", .7) + r(96, 57, 1, 2, "#a6a8ae", .6) + r(98, 55, 1, 3, "#a6a8ae", .5);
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
const VIEWS = ["square", "explore", "bunker", "chronicle", "roundtable", "rave"];
function route() {
  let v = location.hash.slice(1);
  if (v === "chronicle") { location.replace("#desktop"); return; } // 신념 화면은 없앰
  const desk = !v || v === "desktop" || v === "min";
  document.body.classList.toggle("on-desk", desk);
  if (desk) { document.body.dataset.view = "desktop"; $("#win").hidden = true; if (S.rpClosed) { S.rpClosed = false; renderRavePop(); } renderDesk(); setTask(v === "min"); return; }
  const wasHidden = $("#win").hidden; $("#win").hidden = false;
  if (wasHidden) { $("#win").classList.remove("opening"); void $("#win").offsetWidth; $("#win").classList.add("opening"); }
  if (v === "minutes" || v === "room") v = "room";
  if (v === "scribble" || v === "room" || v === "plan" || v === "report" || v === "crew") { S.sub = v; v = "roundtable"; }
  if (v === "agenda" || v === "meeting" || v === "decision") { S.sub = "room"; setMt(v); v = "roundtable"; }
  let exSub = null; if (v === "tip") { exSub = "tip"; v = "explore"; }
  if (!VIEWS.includes(v)) v = "square";
  if (v === "roundtable" && !S.admin) v = "square";
  for (const b of document.querySelectorAll(".sub")) b.setAttribute("aria-pressed", String(b.dataset.sub === S.sub));
  $("#sub-scribble").hidden = S.sub !== "scribble"; $("#sub-room").hidden = S.sub !== "room"; $("#sub-plan").hidden = S.sub !== "plan"; $("#sub-report").hidden = S.sub !== "report"; $("#sub-crew").hidden = S.sub !== "crew";
  for (const x of VIEWS) {
    $("#v-" + x).classList.toggle("on", x === v);
    $("#t-" + x).setAttribute("aria-selected", String(x === v));
  }
  if (v === "explore") EX.setSub(exSub);
  if (v === "explore") EX.render();
  if (v === "bunker") BK.render();
  if (v === "rave") renderRaves();
  const names = { rave: ["레이브", "Rave"], square: ["광장", "Plaza"], explore: ["탐사", "Explore"], bunker: ["벙커", "Bunker"], chronicle: ["신념", "Creed"], roundtable: ["원탁", "Round Table"] };
  document.body.dataset.view = v;
  S.lastView = v; $("#winTitle").innerHTML = `${names[v][0]}<span class="wt-en"> · ${names[v][1]}</span>`;
  $("#winIcon").innerHTML = document.querySelector(`.ico[data-go="${v}"] svg`)?.outerHTML || "";
  setTask(false);
}
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => { location.hash = b.dataset.view; }));
addEventListener("hashchange", route);
document.querySelectorAll(".sub").forEach((b) => b.addEventListener("click", () => { location.hash = b.dataset.sub; }));
// 벙커 안 탭
document.querySelectorAll(".bkt").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".bkt").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  document.querySelectorAll(".bkp").forEach((p) => { p.hidden = p.dataset.bkp !== b.dataset.bk; });
  BK.render();
}));
// 아래 "← 돌아가기"는 메인 메뉴로
document.addEventListener("click", (e) => { if (e.target.closest(".goback")) location.hash = "desktop"; });

/* ───── 머리: 로그인 ───── */
function renderAuth() {
  const a = $("#auth");
  if (!S.fb) { a.innerHTML = `<button class="btn sm" disabled title="Firebase 설정 전입니다">구글로 등록</button>`; return; }
  if (!S.user) { a.innerHTML = `<button class="btn sm" id="login">구글로 등록</button>`; $("#login").onclick = login; return; }
  const u = S.user;
  a.innerHTML = `<div class="me">${u.photoURL ? `<img src="${esc(u.photoURL)}" alt="">` : ""}<button class="btn sm" id="myProfile" type="button" title="내 프로필">${esc(myName())}</button>${S.admin ? `<span class="badge">관리자</span>` : ""}</div>`;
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
  if (!S.fb) return toast("아직 Firebase 설정 전이라 저장할 곳이 없습니다.");
  if (!S.user) return login();
  if (!text) return toast("빈 쪽지는 던질 수 없습니다.");
  const { db, addDoc, collection, serverTimestamp } = S.fb;
  $("#throwBtn").disabled = true;
  try {
    await addDoc(collection(db, "scribbles"), {
      uid: S.user.uid, name: myName(), text, processed: false, createdAt: serverTimestamp()
    });
    ta.value = ""; ta.dispatchEvent(new Event("input")); toast("쪽지를 던졌습니다.");
  } catch (e) { toast("던지기 실패: " + (e.code || e.message)); }
  $("#throwBtn").disabled = false;
});
document.querySelectorAll(".chip[data-f]").forEach((c) => c.addEventListener("click", () => {
  S.filter = c.dataset.f;
  document.querySelectorAll(".chip[data-f]").forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
  renderNotes();
}));
function setCompose(on) {
  S.nWrite = on;
  $("#noteCompose").hidden = !on; $("#noteDetail").hidden = on;
  $("#nWrite").textContent = on ? "던지기" : "쪽지 쓰기";
  $("#nDel").textContent = on ? "취소" : "지우기";
  $("#nDel").hidden = !on && !S.scribbles.find((n) => n.id === S.nSel);
  if (on) setTimeout(() => ta.focus(), 30);
}
$("#nWrite").addEventListener("click", () => { if (S.nWrite) $("#throwBtn").click(); else setCompose(true); });
$("#nDel").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  if (S.nWrite) return setCompose(false);
  const n = S.scribbles.find((x) => x.id === S.nSel); if (!n) return;
  if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "정말 지우기?"; setTimeout(() => { delete b.dataset.armed; if (!S.nWrite) b.textContent = "지우기"; }, 4000); return; }
  delete b.dataset.armed;
  try { await S.fb.deleteDoc(S.fb.doc(S.fb.db, "scribbles", n.id)); toast("쪽지를 지웠습니다."); } catch (er) { toast("지우기 실패: " + (er.code || er.message)); }
});
function renderNotes() {
  const box = $("#notes");
  $("#throwHint").textContent = !S.fb ? "Firebase 설정 전" : "";
  if (!S.fb || !S.admin) {
    $("#nBar").innerHTML = ""; $("#nN").textContent = "";
    box.innerHTML = `<p class="emp">${!S.fb ? "기록소가 아직 문을 열지 않았습니다." : "관리자만 볼 수 있습니다."}</p>`;
    $("#noteDetail").innerHTML = ""; return;
  }
  const list = S.scribbles.filter((n) => S.filter === "all" || (S.filter === "wait" && !n.processed) || (S.filter === "done" && n.processed) || (S.filter === "mine" && n.uid === S.user.uid));
  $("#nN").textContent = `${list.length}장`;
  if (!list.find((n) => n.id === S.nSel)) S.nSel = list[0]?.id || null;
  bulk("scribbles", "scribbles", list.map((n) => n.id), $("#nBar"), renderNotes);
  box.innerHTML = list.map((n) => `<div class="li${S.nSel === n.id ? " on" : ""}" role="listitem" tabindex="0" data-nid="${esc(n.id)}"><span class="l"><input type="checkbox" class="pick" data-id="${esc(n.id)}" aria-label="쪽지 선택"${PICK.scribbles.has(n.id) ? " checked" : ""} style="width:16px;height:16px;accent-color:#5F9B45;flex:none"><span class="t1">${esc(n.text.split("\n")[0])}</span></span><span class="r">${esc(n.name)} · ${n.processed ? "정리됨" : "대기"}</span></div>`).join("")
    || `<p class="emp">아직 여기엔 쪽지가 없습니다. 첫 낙서를 던져 주십시오.</p>`;
  box.querySelectorAll("[data-nid]").forEach((r) => {
    const go = (ev) => { if (ev.target.closest("input")) return; S.nSel = r.dataset.nid; if (S.nWrite) setCompose(false); renderNotes(); };
    r.onclick = go; r.onkeydown = (ev) => { if (ev.key === "Enter") go(ev); };
  });
  wirePicks(box, "scribbles", renderNotes);
  const n = S.scribbles.find((x) => x.id === S.nSel);
  $("#noteDetail").innerHTML = n ? `<p class="eb3">${n.processed ? "정리됨" : "정리 대기"}</p><h2>${esc(n.name)}</h2><p class="full">${esc(n.text)}</p><p class="note">${esc(fmt(n.createdAt))}</p>`
    : `<p class="note" style="margin:0">쪽지를 고르거나, '쪽지 쓰기'로 새 낙서를 던지십시오.</p>`;
  if (!S.nWrite) $("#nDel").hidden = !n;
}

/* ───── 광장 ───── */
$("#postBtn").addEventListener("click", async () => {
  const el = $("#postText"), text = el.value.trim();
  if (!S.fb) return toast("아직 Firebase 설정 전입니다.");
  if (!S.user) return login();
  if (!text) return toast("빈 쪽지는 붙일 수 없습니다.");
  const { db, addDoc, collection, serverTimestamp } = S.fb;
  $("#postBtn").disabled = true;
  try {
    await addDoc(collection(db, "square"), { uid: S.user.uid, name: myName(), text, createdAt: serverTimestamp() });
    el.value = ""; toast("광장에 붙였습니다.");
  } catch (e) { toast("붙이기 실패: " + (e.code || e.message)); }
  $("#postBtn").disabled = false;
});
function renderPosts() {
  const box = $("#posts");
  $("#postHint").textContent = !S.fb ? "Firebase 설정 전" : !S.user ? "붙이려면 구글로 등록하십시오" : "";
  if (!S.fb || !S.user) {
    box.innerHTML = `<div class="parch"><div class="txt">${!S.fb ? "광장이 아직 열리지 않았습니다. 관리자가 Firebase를 연결하면 대원들의 쪽지가 여기에 붙습니다." : "구글로 등록하면 대원들이 붙인 생각을 읽을 수 있습니다."}</div></div>`;
    return;
  }
  if (!S.posts.length) { box.innerHTML = `<div class="parch"><div class="txt">광장이 아직 조용합니다. 첫 생각을 붙여 주십시오.</div></div>`; return; }
  box.innerHTML = S.posts.map((n, i) => `<article class="parch" style="transform:rotate(${((i * 37) % 7 - 3) * 0.5}deg)">
      ${n.uid === S.user.uid || S.admin ? `<button class="xbtn" data-pdel="${esc(n.id)}" aria-label="쪽지 지우기">X</button>` : ""}
      <div class="meta"><b>${esc(n.name)}</b><span>${esc(fmt(n.createdAt))}</span></div>
      <div class="txt">${esc(n.text)}</div></article>`).join("");
  box.querySelectorAll("[data-pdel]").forEach((b) => b.addEventListener("click", async () => {
    if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "지울까?"; b.style.width = "auto"; return; }
    try { await S.fb.deleteDoc(S.fb.doc(S.fb.db, "square", b.dataset.pdel)); toast("쪽지를 지웠습니다."); }
    catch (e) { toast("지우기 실패: " + (e.code || e.message)); }
  }));
}

/* ───── 일대기 ───── */
function renderChronicle() {
  const c = S.chronicle, w = c.world || {};
  const line = (Array.isArray(w.a) && w.a[0]) || w.q;
  if (line) $("#qaQ").textContent = line;
  drawMap(); renderProfile();
}
function drawMap() { SO.draw(); }
function renderProfile() { SO.panel(); }

async function saveChronicle(msg) {
  S.chronicle.updated = today();
  renderChronicle();
  if (!S.fb || !S.admin) return toast("관리자만 저장할 수 있습니다.");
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
    try { await b.commit(); toast(`${set.size}개를 지웠습니다.`); set.clear(); if (kind === "meetings") S.mtSel = PICK.meetings.has(S.mtSel) ? null : S.mtSel; rerender(); }
    catch (e) { toast("삭제 실패: " + e.code); }
  };
}
function wirePicks(box, kind, rerender) {
  box.querySelectorAll(`input.pick`).forEach((c) => c.addEventListener("change", () => { c.checked ? PICK[kind].add(c.dataset.id) : PICK[kind].delete(c.dataset.id); rerender(); }));
}

/* ───────── 계획 (원탁, 관리자) ─────────
   노션처럼: 페이지 목록 → 제목 · 준비물 체크리스트 · 메모. 관리자끼리 실시간으로 같이 쓴다. */
const plNew = () => Math.random().toString(36).slice(2, 10);
function renderPlans() {
  const box = $("#plans"); if (!box) return;
  $("#plN").textContent = S.plans.length ? S.plans.length + "개" : "";
  if (S.plSel && !S.plans.find((p) => p.id === S.plSel)) S.plSel = null;
  if (!S.plSel && S.plans[0] && !isMobile()) S.plSel = S.plans[0].id;
  box.innerHTML = S.plans.length ? S.plans.map((p) => {
    const it = p.items || [], dn = it.filter((i) => i.done).length;
    return `<div class="li${S.plSel === p.id ? " on" : ""}" role="listitem" tabindex="0" data-pl="${esc(p.id)}"><span class="l"><span class="t1">${esc(p.title || "제목 없음")}</span></span><span class="r">${it.length ? dn + " / " + it.length : ""}</span></div>`;
  }).join("") : `<div class="li" style="cursor:default"><span class="l"><span class="t1" style="color:var(--mut)">아직 계획이 없습니다. 새 계획을 누르십시오.</span></span></div>`;
  $("#plDel").hidden = !S.plSel;
  renderPlanDetail();
}
function isMobile() { return matchMedia("(max-width: 760px)").matches; }
function renderPlanDetail() {
  const el = $("#plDetail"), p = S.plans.find((x) => x.id === S.plSel);
  if (!p) { el.innerHTML = `<p class="note">왼쪽에서 계획을 고르거나 <b>새 계획</b>을 누르십시오.</p>`; return; }
  const focus = document.activeElement && el.contains(document.activeElement) ? document.activeElement : null;
  if (el.dataset.id === p.id && focus) {
    // 쓰는 중이면 쓰고 있는 칸은 건드리지 않고 나머지만 맞춘다
    if (!focus.classList.contains("pltitle")) el.querySelector(".pltitle").value = p.title || "";
    if (!focus.classList.contains("plmemo")) el.querySelector(".plmemo").value = p.memo || "";
    if (!focus.closest("#plItems")) { el.querySelector("#plItems").innerHTML = planItemsHtml(p); fitItems(); }
    el.querySelector(".plfoot").textContent = planFoot(p);
    return;
  }
  el.dataset.id = p.id;
  el.innerHTML = `<input class="pltitle" maxlength="80" placeholder="제목 없음" value="${esc(p.title || "")}" aria-label="계획 제목">
    <p class="plsec">준비물</p>
    <div id="plItems">${planItemsHtml(p)}</div>
    <div class="pladd"><span>+</span><input id="plAdd" maxlength="120" placeholder="새 묶음 추가 (예: 사람 이름)"></div>
    <p class="plsec">메모</p>
    <textarea class="plmemo" maxlength="20000" placeholder="컨셉, 진행 순서, 레퍼런스… 자유롭게 적으십시오.">${esc(p.memo || "")}</textarea>
    <p class="plfoot">${esc(planFoot(p))}</p>`;
  autoH(el.querySelector(".plmemo")); fitItems();
}
// 체크 항목 글이 길면 줄바꿈해서 다 보이게
function fitItems() { for (const t of document.querySelectorAll("#plDetail .pltx")) { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; } }
addEventListener("resize", () => { if (!$("#sub-plan").hidden) fitItems(); });
// 노션처럼: 하위 항목이 있으면 ▸/▾ 로 접고 편다. 접힌 항목 밑은 그리지 않는다
const plEnd = (it, k) => { const lv = it[k].lv || 0; let j = k + 1; while (j < it.length && (it[j].lv || 0) > lv) j++; return j; }; // k의 하위 항목이 끝나는 자리
function planItemsHtml(p) {
  const it = p.items || [], out = []; let hide = Infinity;
  it.forEach((i, k) => {
    const lv = i.lv || 0;
    if (lv > hide) return;
    hide = Infinity;
    const kids = k + 1 < it.length && (it[k + 1].lv || 0) > lv;
    let cnt = "";
    if (kids && i.fold) { hide = lv; const sub = it.slice(k + 1, plEnd(it, k)); cnt = `<span class="plcnt">${sub.filter((s) => s.done).length}/${sub.length}</span>`; }
    out.push(`<div class="plit${i.done ? " done" : ""}" data-it="${esc(i.id)}" style="padding-left:${lv * 24}px"><span class="plgrip" aria-label="끌어서 순서 바꾸기" title="끌어서 순서 바꾸기"><svg viewBox="0 0 16 12" width="16" height="12" aria-hidden="true"><path d="M1 1.5h14M1 6h14M1 10.5h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></span>`
      + (kids ? `<button class="plfold" type="button" aria-expanded="${!i.fold}" aria-label="${i.fold ? "펼치기" : "접기"}">${i.fold ? "▸" : "▾"}</button>` : `<span class="plfold sp"></span>`)
      + `<input type="checkbox"${i.done ? " checked" : ""} aria-label="완료"><textarea class="pltx" rows="1" maxlength="200" aria-label="항목 글">${esc(i.text || "")}</textarea>${cnt}`
      + `<span class="plind"><button class="plin" type="button" data-m="-1" aria-label="위로">↑</button><button class="plin" type="button" data-m="1" aria-label="아래로">↓</button><button class="plin" type="button" data-d="-1" aria-label="내어쓰기">←</button><button class="plin" type="button" data-d="1" aria-label="들여쓰기">→</button></span>`
      + `<button class="plx" type="button" aria-label="항목 지우기">×</button></div>`);
  });
  return out.join("");
}
function planRedraw(id, focusId, atEnd) {
  const p = S.plans.find((x) => x.id === id); if (!p) return;
  $("#plItems").innerHTML = planItemsHtml(p); fitItems();
  if (focusId) { const t = $(`#plItems [data-it="${focusId}"] .pltx`); if (t) { t.focus(); if (atEnd) t.setSelectionRange(t.value.length, t.value.length); } }
}
// 묶음째 옮기기: k의 하위 항목까지 to 자리로, 맨 위 항목의 칸을 nl로
function planMoveBlock(id, k, to, nl) {
  const p = S.plans.find((x) => x.id === id); if (!p) return;
  const it = p.items || [], e = plEnd(it, k); if (to > k && to < e) return; // 자기 하위 안으로는 못 간다
  const block = it.splice(k, e - k); if (to > k) to -= block.length;
  const prevLv = to > 0 ? (it[to - 1].lv || 0) : -1;
  nl = Math.max(0, Math.min(3, nl, prevLv + 1));
  const diff = nl - (block[0].lv || 0); for (const b of block) b.lv = Math.max(0, Math.min(3, (b.lv || 0) + diff));
  it.splice(to, 0, ...block);
  if (to > 0 && nl > (it[to - 1].lv || 0)) it[to - 1].fold = false;
  planSave(id, { items: it }); planRedraw(id, block[0].id, true);
}
// ↑↓: 같은 묶음 안에서 한 칸씩 (하위 항목도 같이)
function planStep(id, iid, d) {
  const p = S.plans.find((x) => x.id === id); if (!p) return;
  const it = p.items || [], k = it.findIndex((i) => i.id === iid); if (k < 0) return;
  const lv = it[k].lv || 0;
  if (d < 0) { let j = k - 1; while (j >= 0 && (it[j].lv || 0) > lv) j--; if (j < 0 || (it[j].lv || 0) < lv) return; planMoveBlock(id, k, j, lv); }
  else { const e = plEnd(it, k); if (e >= it.length || (it[e].lv || 0) !== lv) return; planMoveBlock(id, k, plEnd(it, e), lv); }
}
// 들여쓰기: 그 항목의 하위 항목도 함께 옮긴다
function planIndent(id, iid, d) {
  const p = S.plans.find((x) => x.id === id); if (!p) return;
  const it = p.items || [], k = it.findIndex((i) => i.id === iid); if (k < 0) return;
  const lv = it[k].lv || 0, nl = Math.max(0, Math.min(3, lv + d));
  if (d > 0 && (k === 0 || nl > (it[k - 1].lv || 0) + 1)) return; // 위 항목보다 두 칸 이상 들어갈 수 없다
  const e = plEnd(it, k), diff = nl - lv; if (!diff) return;
  for (let j = k; j < e; j++) it[j].lv = Math.max(0, Math.min(3, (it[j].lv || 0) + diff));
  if (k > 0) it[k - 1].fold = false;
  planSave(id, { items: it }); planRedraw(id, iid, true);
}
const planFoot = (p) => (p.updatedBy ? "마지막 수정 · " + p.updatedBy + (p.updatedAt ? " · " + fmt(p.updatedAt) : "") : "");
function autoH(t) { if (!t) return; t.style.height = "auto"; t.style.height = Math.max(220, t.scrollHeight + 4) + "px"; }
async function planSave(id, data) {
  const { db, doc, updateDoc, serverTimestamp } = S.fb;
  try { await updateDoc(doc(db, "plans", id), { ...data, updatedBy: myName(), updatedAt: serverTimestamp() }); }
  catch (er) { toast("저장 실패: " + (er.code || er.message)); }
}
function planItems(id, fn) {
  const p = S.plans.find((x) => x.id === id); if (!p) return;
  const items = fn((p.items || []).map((i) => ({ ...i })));
  p.items = items; planSave(id, { items });
  const f = document.activeElement; if (!(f && f.closest && f.closest("#plItems"))) { $("#plItems").innerHTML = planItemsHtml(p); fitItems(); }
  renderPlansListOnly();
}
function renderPlansListOnly() {
  for (const li of document.querySelectorAll("#plans .li[data-pl]")) {
    const p = S.plans.find((x) => x.id === li.dataset.pl); if (!p) continue;
    const it = p.items || [], dn = it.filter((i) => i.done).length;
    li.querySelector(".t1").textContent = p.title || "제목 없음";
    li.querySelector(".r").textContent = it.length ? dn + " / " + it.length : "";
  }
}
const plTimers = {};
function planLater(key, fn, ms = 700) { clearTimeout(plTimers[key]); plTimers[key] = setTimeout(fn, ms); }
$("#plans").addEventListener("click", (e) => {
  const li = e.target.closest("[data-pl]"); if (!li) return;
  S.plSel = li.dataset.pl; $("#plDetail").dataset.id = ""; renderPlans();
  if (isMobile()) $("#plDetail").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("#plNew").addEventListener("click", async () => {
  const { db, addDoc, collection, serverTimestamp } = S.fb;
  try {
    const ref = await addDoc(collection(db, "plans"), { title: "", items: [], memo: "", by: myName(), createdAt: serverTimestamp(), updatedBy: myName(), updatedAt: serverTimestamp() });
    S.plSel = ref.id; $("#plDetail").dataset.id = "";
    setTimeout(() => { const t = $("#plDetail .pltitle"); if (t) t.focus(); if (isMobile()) $("#plDetail").scrollIntoView({ behavior: "smooth" }); }, 300);
  } catch (er) { toast("만들기 실패: " + (er.code || er.message)); }
});
$("#plDel").addEventListener("click", async () => {
  const p = S.plans.find((x) => x.id === S.plSel); if (!p) return;
  const b = $("#plDel");
  if (b.dataset.arm !== p.id) { b.dataset.arm = p.id; b.textContent = "한 번 더 누르면 지웁니다"; setTimeout(() => { b.dataset.arm = ""; b.textContent = "지우기"; }, 3000); return; }
  b.dataset.arm = ""; b.textContent = "지우기";
  try { await S.fb.deleteDoc(S.fb.doc(S.fb.db, "plans", p.id)); S.plSel = null; toast("계획을 지웠습니다."); } catch (er) { toast("지우기 실패: " + (er.code || er.message)); }
});
$("#plDetail").addEventListener("input", (e) => {
  const id = $("#plDetail").dataset.id, p = S.plans.find((x) => x.id === id); if (!p) return;
  const t = e.target;
  if (t.classList.contains("pltitle")) { p.title = t.value; renderPlansListOnly(); planLater("t" + id, () => planSave(id, { title: t.value.trim() })); }
  else if (t.classList.contains("plmemo")) { p.memo = t.value; autoH(t); planLater("m" + id, () => planSave(id, { memo: t.value })); }
  else if (t.classList.contains("pltx")) {
    const iid = t.closest("[data-it]").dataset.it, it = (p.items || []).find((i) => i.id === iid); if (it) it.text = t.value.replace(/\n/g, " ");
    t.style.height = "auto"; t.style.height = t.scrollHeight + "px";
    planLater("i" + id, () => planSave(id, { items: p.items }));
  }
});
$("#plDetail").addEventListener("change", (e) => {
  const t = e.target; if (t.type !== "checkbox") return;
  const id = $("#plDetail").dataset.id, iid = t.closest("[data-it]").dataset.it;
  t.closest(".plit").classList.toggle("done", t.checked);
  planItems(id, (items) => items.map((i) => i.id === iid ? { ...i, done: t.checked } : i));
});
$("#plDetail").addEventListener("click", (e) => {
  const id = $("#plDetail").dataset.id, row = e.target.closest("[data-it]"); if (!row) return;
  const p = S.plans.find((x) => x.id === id), it = (p && p.items) || [], k = it.findIndex((i) => i.id === row.dataset.it); if (k < 0) return;
  if (e.target.closest(".plfold")) { it[k].fold = !it[k].fold; planSave(id, { items: it }); planRedraw(id); return; }
  if (e.target.closest(".plx")) {
    const e2 = plEnd(it, k), n = e2 - k;
    if (n > 1 && row.dataset.arm !== "1") { row.dataset.arm = "1"; toast(`하위 항목 ${n - 1}개도 함께 지워집니다. 한 번 더 누르면 지웁니다.`); setTimeout(() => { row.dataset.arm = ""; }, 3000); return; }
    it.splice(k, n); planSave(id, { items: it }); planRedraw(id); renderPlansListOnly();
  }
});
// 들여쓰기 버튼: 누르는 순간 처리해서 글 칸의 포커스를 잃지 않는다 (폰에서도)
$("#plDetail").addEventListener("pointerdown", (e) => {
  const b = e.target.closest(".plin"); if (!b) return;
  e.preventDefault(); const id = $("#plDetail").dataset.id, iid = b.closest("[data-it]").dataset.it;
  if (b.dataset.m) planStep(id, iid, +b.dataset.m); else planIndent(id, iid, +b.dataset.d);
});
$("#plDetail").addEventListener("keydown", (e) => {
  const t = e.target, id = $("#plDetail").dataset.id;
  if (e.isComposing) return;
  const p = S.plans.find((x) => x.id === id), row = t.closest && t.closest("[data-it]");
  if (row && p && t.classList.contains("pltx")) {
    const it = p.items || [], k = it.findIndex((i) => i.id === row.dataset.it); if (k < 0) return;
    if (e.key === "Tab") { e.preventDefault(); planIndent(id, it[k].id, e.shiftKey ? -1 : 1); return; }
    if (e.key === "Enter") {
      // 바로 아래에 새 항목. 펼쳐진 하위 항목이 있으면 그 첫 칸으로
      e.preventDefault(); clearTimeout(plTimers["i" + id]);
      const lv = it[k].lv || 0, kids = k + 1 < it.length && (it[k + 1].lv || 0) > lv && !it[k].fold;
      const at = it[k].fold ? plEnd(it, k) : k + 1, ni = { id: plNew(), text: "", done: false, lv: kids ? lv + 1 : lv };
      it.splice(at, 0, ni); planSave(id, { items: it }); planRedraw(id, ni.id); renderPlansListOnly(); return;
    }
    if (e.key === "Backspace" && !t.value && !(k + 1 < it.length && (it[k + 1].lv || 0) > (it[k].lv || 0))) {
      // 빈 항목에서 지우기를 누르면 항목을 없애고 위 항목으로
      e.preventDefault(); it.splice(k, 1);
      let prev = null; for (let j = k - 1; j >= 0; j--) { if ($(`#plItems [data-it="${it[j].id}"]`)) { prev = it[j].id; break; } }
      planSave(id, { items: it }); planRedraw(id, prev, true); renderPlansListOnly(); return;
    }
    return;
  }
  if (e.key !== "Enter") return;
  if (t.id === "plAdd") {
    e.preventDefault(); const v = t.value.trim(); if (!v) return;
    t.value = ""; planItems(id, (items) => [...items, { id: plNew(), text: v, done: false, lv: 0 }]);
    planRedraw(id); t.focus();
  } else if (t.classList.contains("pltitle")) { e.preventDefault(); const a = $("#plAdd"); if (a) a.focus(); }
});
// ⋮⋮ 손잡이를 끌어 순서 바꾸기 (마우스·터치). 놓는 자리 바로 아래 항목과 같은 칸이 된다
(() => {
  let drag = null;
  const rowsNow = () => [...document.querySelectorAll("#plItems .plit")];
  $("#plDetail").addEventListener("pointerdown", (e) => {
    const g = e.target.closest(".plgrip"); if (!g) return;
    e.preventDefault();
    const row = g.closest("[data-it]"), box = $("#plItems");
    const line = document.createElement("div"); line.className = "pldrop"; box.appendChild(line);
    drag = { id: $("#plDetail").dataset.id, iid: row.dataset.it, row, line, at: null, pid: e.pointerId };
    row.classList.add("dragging"); g.setPointerCapture(e.pointerId);
  });
  $("#plDetail").addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const rows = rowsNow(), box = $("#plItems").getBoundingClientRect();
    let before = null; for (const r of rows) { const b = r.getBoundingClientRect(); if (e.clientY < b.top + b.height / 2) { before = r; break; } }
    drag.at = before ? before.dataset.it : "__end";
    const ref = before || rows[rows.length - 1], rb = ref.getBoundingClientRect();
    drag.line.style.top = (before ? rb.top : rb.bottom) - box.top + "px";
    drag.line.style.left = (parseFloat((before || ref).style.paddingLeft) || 0) + 16 + "px";
    // 화면 끝 가까이면 스크롤
    const sc = $("#winBody"), tgt = sc && sc.scrollHeight > sc.clientHeight ? sc : window;
    if (e.clientY < 110) tgt.scrollBy(0, -14); else if (e.clientY > innerHeight - 110) tgt.scrollBy(0, 14);
  });
  const end = (e) => {
    if (!drag || (e && e.pointerId !== drag.pid)) return;
    const d = drag; drag = null; d.row.classList.remove("dragging"); d.line.remove();
    if (!d.at) return;
    const p = S.plans.find((x) => x.id === d.id); if (!p) return;
    const it = p.items || [], k = it.findIndex((i) => i.id === d.iid); if (k < 0) return;
    let to, nl;
    if (d.at === "__end") { to = it.length; const last = rowsNow().pop(); nl = last ? (it.find((i) => i.id === last.dataset.it)?.lv || 0) : 0; }
    else { to = it.findIndex((i) => i.id === d.at); nl = it[to].lv || 0; }
    if (to === k || to === plEnd(it, k)) { if (d.at === "__end" || to === plEnd(it, k)) { /* 같은 자리 */ } }
    planMoveBlock(d.id, k, to, nl);
  };
  $("#plDetail").addEventListener("pointerup", end);
  $("#plDetail").addEventListener("pointercancel", () => { if (drag) { drag.row.classList.remove("dragging"); drag.line.remove(); drag = null; } });
})();
$("#plDetail").addEventListener("focusout", () => setTimeout(() => { if (!$("#plDetail").contains(document.activeElement)) renderPlanDetail(); }, 0));

function renderAgenda() {
  if (!S.admin) return;
  const list = S.agenda.filter((a) => S.agF === "all" || (S.agF === "open" ? AG_OPEN.includes(a.status || "대기") : a.status === "의결"));
  const set = PICK.agenda;
  bulk("agenda", "agenda", list.map((a) => a.id), $("#agBar"), renderAgenda,
    `<button class="btn sm" id="agHold" type="button"${set.size ? "" : " disabled"}>선택 보류</button><button class="btn sm" id="agBack" type="button"${set.size ? "" : " disabled"}>선택 되살리기</button>`);
  if (!list.find((a) => a.id === S.agSel)) S.agSel = list[0]?.id || null;
  $("#agN").textContent = `${list.length}건`;
  $("#agenda").innerHTML = list.length ? list.map((a) => `<div class="li${S.agSel === a.id ? " on" : ""}" role="listitem" tabindex="0" data-ag-id="${esc(a.id)}"><span class="l">${esc(a.title)}${set.has(a.id) ? `<span class="pk">✓ 회의</span>` : ""}</span><span class="r">${esc(a.status || "대기")}</span></div>`).join("")
    : `<p class="emp">${S.agF === "open" ? "열린 안건이 없습니다. 낙서장에 던지면 Claude가 안건으로 올립니다." : "없습니다."}</p>`;
  $("#agenda").querySelectorAll("[data-ag-id]").forEach((r) => {
    const go = () => { S.agSel = r.dataset.agId; renderAgenda(); };
    r.onclick = go; r.onkeydown = (ev) => { if (ev.key === "Enter") go(); };
  });
  const cur = S.agenda.find((a) => a.id === S.agSel);
  $("#agDetail").innerHTML = cur ? `<p class="eb3">${esc(cur.status || "대기")}</p><h2>${esc(cur.title)}</h2>${cur.desc ? `<p>${esc(cur.desc)}</p>` : ""}<p class="note">${esc(cur.from || "직접")} · ${esc(fmt(cur.createdAt))}</p>`
    : `<p class="note" style="margin:0">왼쪽에서 안건을 고르십시오.</p>`;
  const done = cur?.status === "의결";
  $("#agPick").disabled = !cur || done;
  $("#agPick").textContent = cur && set.has(cur.id) ? "회의에서 빼기" : "회의에 올리기";
  const open = [...set].filter((id) => S.agenda.find((a) => a.id === id && a.status !== "의결"));
  $("#startMeeting").disabled = !open.length;
  $("#startMeeting").textContent = open.length ? `안건 ${open.length}개로 회의 열기` : "안건 열기";
  const setStatus = async (st) => {
    const { db, doc, writeBatch } = S.fb, b = writeBatch(db);
    for (const id of set) b.update(doc(db, "agenda", id), { status: st });
    try { await b.commit(); set.clear(); toast(st === "보류" ? "보류했습니다." : "되살렸습니다."); } catch (e) { toast("실패: " + e.code); }
  };
  $("#agHold").onclick = () => setStatus("보류");
  $("#agBack").onclick = () => setStatus("대기");
}
$("#agPick").addEventListener("click", () => {
  const id = S.agSel; if (!id) return;
  PICK.agenda.has(id) ? PICK.agenda.delete(id) : PICK.agenda.add(id); renderAgenda();
});
$("#agAdd").addEventListener("click", async () => {
  const t = $("#agTitle").value.trim(); if (!t) return toast("안건을 적어 주십시오.");
  const { db, addDoc, collection, serverTimestamp } = S.fb;
  try { await addDoc(collection(db, "agenda"), { title: t, desc: $("#agDesc").value.trim(), status: "대기", from: "직접 · " + myName(), createdAt: serverTimestamp() }); $("#agTitle").value = ""; $("#agDesc").value = ""; toast("안건을 올렸습니다."); }
  catch (e) { toast("실패: " + e.code); }
});
$("#startMeeting").addEventListener("click", async () => {
  const picked = S.agenda.filter((a) => PICK.agenda.has(a.id) && a.status !== "의결"); if (!picked.length) return;
  const { db, doc, collection, writeBatch, serverTimestamp } = S.fb, b = writeBatch(db), ref = doc(collection(db, "meetings"));
  b.set(ref, { title: `${today()} 회의`, date: today(), agenda: picked.map((a) => ({ id: a.id, title: a.title, desc: a.desc || "" })), notes: "", status: "진행 중", by: myName(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  for (const a of picked) b.update(doc(db, "agenda", a.id), { status: "논의 중" });
  S.mtSel = ref.id;
  try { await b.commit(); PICK.agenda.clear(); setMt("meeting"); renderMeetings(); renderAgenda(); toast("회의를 열었습니다."); } catch (e) { toast("실패: " + e.code); }
});

function renderMeetings() {
  if (!S.admin) return;
  const set = PICK.meetings;
  bulk("meetings", "meetings", S.meetings.map((m) => m.id), $("#mtBar"), renderMeetings);
  $("#mtList").innerHTML = S.meetings.length ? S.meetings.map((m) => `<li style="display:flex;gap:8px;align-items:center"><input type="checkbox" class="pick" data-id="${esc(m.id)}" aria-label="${esc(m.title)} 선택"${set.has(m.id) ? " checked" : ""} style="width:20px;height:20px;accent-color:#f4f4f2;flex:none"><button aria-current="${S.mtSel === m.id}" data-open="${esc(m.id)}">${esc(m.title)}<small>${esc(m.status)} · 안건 ${(m.agenda || []).length}개</small></button></li>`).join("")
    : `<li class="note" style="padding:10px 0">아직 회의가 없습니다. 안건 탭에서 안건을 체크하고 회의 진행을 누르십시오.</li>`;
  wirePicks($("#mtList"), "meetings", renderMeetings);
  $("#mtList").querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => { S.mtSel = b.dataset.open; renderMeetings(); }));
  const m = S.meetings.find((x) => x.id === S.mtSel), ed = $("#mtEditor");
  if (!m) { ed.innerHTML = `<p class="note" style="margin:0">왼쪽에서 회의를 고르십시오.</p>`; ed.dataset.id = ""; return; }
  if (ed.dataset.id === m.id && ed.dataset.dirty === "1") return; // 쓰는 중에는 덮어쓰지 않습니다
  ed.dataset.id = m.id; ed.dataset.dirty = "";
  const locked = m.status !== "진행 중";
  ed.innerHTML = `<label class="note" for="mtTitle">회의 이름</label><input id="mtTitle" value="${esc(m.title)}"${locked ? " disabled" : ""} style="width:100%;background:#111214;border:2px solid var(--mid);padding:8px 10px;font-size:16px">
    <h3 style="margin-top:16px">안건 <span class="badge" style="font-size:13px">${esc(m.status)}</span></h3>
    <ol class="mtag">${(m.agenda || []).map((a) => `<li><b>${esc(a.title)}</b>${a.desc ? ` <span class="note">${esc(a.desc)}</span>` : ""}</li>`).join("")}</ol>
    <label class="note" for="mtNotes">회의 기록 · 결정된 건 "결정: …"으로 적으면 의결 때 바로 올라갑니다</label>
    <textarea id="mtNotes"${locked ? " disabled" : ""} placeholder="1. #001 날짜&#10;- 석진: 12/20이 물때 좋음&#10;결정: #001은 12월 20일(토)">${esc(m.notes)}</textarea>
    <div class="row">${locked ? `<span class="note">${m.status === "의결 요청" ? "의결 요청됨. Claude가 새벽에 정리합니다." : "의결이 끝난 회의입니다."}</span>` : `<button class="btn" id="mtSave" type="button">저장</button><button class="btn" id="mtDecide" type="button">의결</button>`}</div>`;
  ed.querySelectorAll("input,textarea").forEach((x) => x.addEventListener("input", () => { ed.dataset.dirty = "1"; }));
  if (locked) return;
  const title = () => $("#mtTitle").value.trim() || m.title;
  $("#mtSave").onclick = async () => {
    const { db, doc, updateDoc, serverTimestamp } = S.fb;
    try { await updateDoc(doc(db, "meetings", m.id), { title: title(), notes: $("#mtNotes").value, updatedAt: serverTimestamp() }); ed.dataset.dirty = ""; toast("회의록을 저장했습니다."); }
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
    try { await b.commit(); ed.dataset.dirty = ""; toast(lines.length ? `의결 사항에 ${lines.length}건 올렸습니다. 나머지는 Claude가 정리합니다.` : "의결 요청했습니다. Claude가 새벽에 의결 사항을 정리합니다."); }
    catch (e) { toast("의결 실패: " + e.code); }
  };
}

function renderDecisions() {
  if (!S.admin) return;
  const set = PICK.decisions, pend = S.meetings.filter((m) => m.status === "의결 요청").length;
  $("#decPending").textContent = pend ? `Claude 정리를 기다리는 회의 ${pend}건 · 매일 새벽 5시쯤 정리됩니다` : "";
  bulk("decisions", "decisions", S.decisions.map((d) => d.id), $("#decBar"), renderDecisions);
  $("#decisions").innerHTML = S.decisions.length ? S.decisions.map((d) => `<li>
      <input type="checkbox" class="pick" id="dc-${esc(d.id)}" data-id="${esc(d.id)}"${set.has(d.id) ? " checked" : ""}>
      <label for="dc-${esc(d.id)}"><b>${esc(d.text)}</b><br><span class="note">${esc(d.date || "")} · ${esc(d.meetingTitle || "")}${d.agendaTitle ? " · 안건: " + esc(d.agendaTitle) : ""} · ${esc(d.by || "")}</span></label></li>`).join("")
    : `<li class="note">아직 의결된 게 없습니다.</li>`;
  wirePicks($("#decisions"), "decisions", renderDecisions);
}

document.querySelectorAll(".ct").forEach((b) => b.addEventListener("click", () => {
  S.crewTab = b.dataset.ct; document.querySelectorAll(".ct").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  $("#ct-users").hidden = S.crewTab === "log"; $("#ct-log").hidden = S.crewTab !== "log";
  S.crewTab === "log" ? renderBotlog() : renderUsers();
}));
function crewBtns(a, b) {
  for (const [el, d] of [[$("#cA"), a], [$("#cB"), b]]) {
    el.hidden = !d; if (!d) continue;
    el.textContent = d.t; delete el.dataset.armed;
    el.onclick = async () => {
      if (d.sure && el.dataset.armed !== "1") { el.dataset.armed = "1"; el.textContent = d.sure; setTimeout(() => { if (el.dataset.armed) { delete el.dataset.armed; el.textContent = d.t; } }, 4000); return; }
      delete el.dataset.armed; await d.f();
    };
  }
}
function renderUsers() {
  if (!S.admin || S.crewTab === "log") return;
  const owner = (u) => (u.email || "").toLowerCase() === OWNER_EMAIL.toLowerCase();
  const nm = (u) => u.nick || S.profilesAll?.[u.id]?.nick || u.name || "이름 없음";
  const role = (u) => owner(u) ? "최고 관리자" : S.bans.has(u.id) ? "추방됨" : S.admins.has(u.id) ? "관리자" : "대원";
  const list = [...S.users].sort((a, b) => (S.bans.has(a.id) ? 1 : 0) - (S.bans.has(b.id) ? 1 : 0));
  if (!list.find((u) => u.id === S.userSel)) S.userSel = list[0]?.id || null;
  $("#usersN").textContent = `${list.length}명`;
  $("#users").innerHTML = list.map((u) => `<div class="li${S.userSel === u.id ? " on" : ""}" role="listitem" tabindex="0" data-uid="${esc(u.id)}"${S.bans.has(u.id) ? ' style="opacity:.6"' : ""}><span class="l">${esc(nm(u))}</span><span class="r">${role(u)}</span></div>`).join("")
    || `<p class="emp">아직 로그인한 사람이 없습니다.</p>`;
  $("#users").querySelectorAll("[data-uid]").forEach((r) => { const go = () => { S.userSel = r.dataset.uid; renderUsers(); }; r.onclick = go; r.onkeydown = (ev) => { if (ev.key === "Enter") go(); }; });
  const u = list.find((x) => x.id === S.userSel), det = $("#crewDetail");
  if (!u) { det.innerHTML = ""; return crewBtns(); }
  const pr = S.profilesAll?.[u.id] || {};
  det.innerHTML = `<p class="eb3">${role(u)}</p><h2>${esc(nm(u))}</h2>${pr.bio ? `<p>${esc(pr.bio)}</p>` : ""}
    <div class="kv"><span>본명</span><span>${esc(u.realName || u.name || "-")}</span></div><div class="kv"><span>이메일</span><span>${esc(u.email || "-")}</span></div>
    ${pr.prevJob ? `<div class="kv"><span>멸망 이전</span><span>${esc(pr.prevJob)}</span></div>` : ""}${pr.role ? `<div class="kv"><span>현재 역할</span><span>${esc(pr.role)}</span></div>` : ""}
    <p class="note" style="margin-top:16px">관리자는 원탁에 들어오고 다른 사람을 관리자로 임명할 수 있습니다. 추방하면 로그인해도 쫓겨나고 광장·주소록에서 보이지 않습니다.</p>`;
  const { db, doc, setDoc, deleteDoc, serverTimestamp } = S.fb, on = S.admins.has(u.id), banned = S.bans.has(u.id), self = u.id === S.user?.uid;
  if (owner(u)) return crewBtns();
  if (banned) return crewBtns(null, { t: "추방 해제", f: async () => { try { await deleteDoc(doc(db, "bans", u.id)); toast(`${nm(u)} 님의 추방을 풀었습니다.`); } catch (e) { toast("실패: " + (e.code || e.message)); } } });
  crewBtns(
    { t: on ? "관리자 해제" : "관리자로 임명", f: async () => {
      try {
        if (on) { await deleteDoc(doc(db, "admins", u.id)); toast(`${nm(u)} 님의 관리자 권한을 거뒀습니다.`); }
        else { await setDoc(doc(db, "admins", u.id), { name: u.name || "", email: u.email || "", by: S.user.email, at: serverTimestamp() }); toast(`${nm(u)} 님을 관리자로 임명했습니다.`); }
      } catch (e) { toast("실패: " + (e.code || e.message)); }
    } },
    self ? null : { t: "추방", sure: "정말 추방?", f: async () => {
      try {
        await setDoc(doc(db, "bans", u.id), { name: nm(u), email: u.email || "", by: S.user.email, at: serverTimestamp() });
        if (S.admins.has(u.id)) await deleteDoc(doc(db, "admins", u.id));
        toast(`${nm(u)} 님을 추방했습니다.`);
      } catch (e) { toast("실패: " + (e.code || e.message)); }
    } });
}

function renderBotlog() {
  if (!S.admin || S.crewTab !== "log") return;
  const box = $("#botlog");
  if (!S.botlog.find((l) => l.id === S.logSel)) S.logSel = S.botlog[0]?.id || null;
  $("#logN").textContent = `${S.botlog.length}건`;
  box.innerHTML = S.botlog.map((l) => `<div class="li${S.logSel === l.id ? " on" : ""}" role="listitem" tabindex="0" data-lid="${esc(l.id)}"><span class="l">${esc(fmt(l.at))}</span><span class="r">${l.undone ? "되돌림" : (l.changed || []).length ? `${(l.changed || []).length}곳 바꿈` : "바뀐 것 없음"}</span></div>`).join("")
    || `<p class="emp">아직 자동 정리 기록이 없습니다.</p>`;
  box.querySelectorAll("[data-lid]").forEach((r) => { const go = () => { S.logSel = r.dataset.lid; renderBotlog(); }; r.onclick = go; r.onkeydown = (ev) => { if (ev.key === "Enter") go(); }; });
  const l = S.botlog.find((x) => x.id === S.logSel), det = $("#crewDetail");
  if (!l) { det.innerHTML = ""; return crewBtns(); }
  det.innerHTML = `<p class="eb3">자동 정리${l.undone ? " · 되돌림" : ""}</p><h2>${esc(fmt(l.at))}</h2><p class="full">${esc(l.summary || "")}</p>
    ${(l.changed || []).length ? `<div class="kv"><span>바꾼 곳</span><span>${esc(l.changed.join(", "))}</span></div>` : ""}${l.sources?.length ? `<div class="kv"><span>읽은 것</span><span>${esc(l.sources.join(", "))}</span></div>` : ""}`;
  crewBtns(null, l.before && !l.undone ? { t: "신념 되돌리기", sure: "이 정리 전으로 되돌릴까?", f: async () => {
    const { db, doc, writeBatch } = S.fb, w = writeBatch(db);
    try { w.set(doc(db, "chronicle", "main"), JSON.parse(l.before)); w.update(doc(db, "botlog", l.id), { undone: true }); await w.commit(); toast("신념을 되돌렸습니다."); }
    catch (e) { toast("되돌리기 실패: " + (e.code || e.message)); }
  } } : null);
}

/* ───── 생존자 등록 (닉네임) ───── */
function openReg(first) {
  const d = $("#reg"), pr = S.profile || {};
  $("#regTitle").textContent = first ? "생존자 등록" : "내 프로필";
  for (const k of ["prevJob", "role", "tools", "food", "hobby", "bio"]) $("#reg-" + k).value = pr[k] || "";
  $("#regNick").value = pr.nick || ""; $("#regReal").value = S.myReal || pr.real || ""; $("#regShow").checked = !!pr.showReal;
  $("#regClose").hidden = first; $("#regMsg").textContent = "";
  d.dataset.first = first ? "1" : ""; d.showModal(); $("#regNick").focus();
}
$("#reg").addEventListener("cancel", (e) => { if ($("#reg").dataset.first) e.preventDefault(); });
$("#regClose").addEventListener("click", () => $("#reg").close());
$("#regLogout").addEventListener("click", (e) => {
  const b = e.currentTarget;
  if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "정말 로그아웃?"; setTimeout(() => { delete b.dataset.sure; b.textContent = "로그아웃"; }, 4000); return; }
  delete b.dataset.sure; b.textContent = "로그아웃";
  $("#reg").close(); S.fb.signOut(S.fb.auth);
});
$("#regSave").addEventListener("click", async () => {
  const nick = $("#regNick").value.trim(), real = $("#regReal").value.trim(), showReal = $("#regShow").checked;
  if (!nick) return ($("#regMsg").textContent = "닉네임을 정해 주십시오.");
  if (nick.length > 16) return ($("#regMsg").textContent = "닉네임은 16자까지입니다.");
  const { db, doc, setDoc, serverTimestamp } = S.fb;
  try {
    // 본명은 보여 주기를 켰을 때만 공개 프로필에 쓰고, 아니면 본인·관리자만 보는 곳에 둔다
    const extra = Object.fromEntries(["prevJob", "role", "tools", "food", "hobby", "bio"].map((k) => [k, $("#reg-" + k).value.trim().slice(0, 200)]));
    await setDoc(doc(db, "profiles", S.user.uid), { nick, real: showReal ? real : "", showReal: showReal && !!real, ...extra, updatedAt: serverTimestamp() });
    await setDoc(doc(db, "users", S.user.uid), { nick, realName: real }, { merge: true }).catch(() => {});
    S.myReal = real;
    S.profile = { nick, real, showReal: showReal && !!real, ...extra }; $("#reg").close(); renderAuth(); drawMap(); renderProfile();
    toast(`${nick} 님, 생존자 네트워크에 등록됐습니다.`);
  } catch (e) { $("#regMsg").textContent = "저장 실패: " + (e.code || e.message); }
});


/* ───── 제보함 ───── */
const REP_ST = ["새 제보", "검토함", "채택", "보류", "거점 확정"];
const KW = { bridge: "다리 밑", abandoned: "폐시설", parking: "주차장", landfill: "매립지", sand: "모래밭", shingle: "자갈밭", quarry: "채석장", brownfield: "재개발 터", greenfield: "빈 터" };
const repName = (sp) => sp.name || `${KW[sp.kind] || "공터"}${sp.region ? " · " + sp.region : ""}`;
async function setRepStatus(r, now) {
  const { db, doc, updateDoc } = S.fb, was = r.status;
  try {
    await updateDoc(doc(db, "reports", r.id), { status: now });
    // 그 베뉴에서 진행하기로 확정되면 제보한 대원에게 '정찰병'
    const nm = repName(r.spot || {}), bref = doc(db, "bunkers", r.uid);
    const at = new Date(Date.now() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ").replace("-", ".");
    if (now === "거점 확정" && was !== "거점 확정") {
      const snap = await S.fb.getDoc(bref), cur = snap.exists() ? snap.data() : {};
      const titles = [...new Set(["정찰병", ...(cur.titles || [])])], log = [{ at, text: `내가 제보한 ${nm}에서 탐사를 열기로 했습니다. 정찰병 칭호를 받았습니다.` }, ...(cur.log || [])].slice(0, 80);
      await S.fb.setDoc(bref, { titles, log }, { merge: true });
      toast(`${r.name || "제보한 대원"} 님에게 정찰병 칭호를 줬습니다.`);
    } else if (was === "거점 확정" && now !== "거점 확정") {
      const other = (S.reports || []).some((x) => x.id !== r.id && x.uid === r.uid && x.status === "거점 확정");
      if (!other) { const snap = await S.fb.getDoc(bref); if (snap.exists()) await S.fb.setDoc(bref, { titles: (snap.data().titles || []).filter((t) => t !== "정찰병") }, { merge: true }); toast("확정을 풀어서 정찰병 칭호도 거뒀습니다."); }
      else toast("상태를 바꿨습니다.");
    } else toast("상태를 바꿨습니다.");
  } catch (e) { toast("실패: " + (e.code || e.message)); }
}
$("#repDel").addEventListener("click", (e) => {
  const b = e.currentTarget, r = (S.reports || []).find((x) => x.id === S.repSel); if (!r) return;
  if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "정말 지우기?"; setTimeout(() => { delete b.dataset.armed; b.textContent = "지우기"; }, 4000); return; }
  delete b.dataset.armed; b.textContent = "지우기";
  S.fb.deleteDoc(S.fb.doc(S.fb.db, "reports", r.id)).then(() => toast("지웠습니다."), (er) => toast("실패: " + er.code));
});
function renderReports() {
  const list = S.reports || [], fresh = list.filter((r) => r.status === "새 제보").length;
  $("#repCount").hidden = !fresh; $("#repCount").textContent = fresh;
  if (!list.find((r) => r.id === S.repSel)) S.repSel = list[0]?.id || null;
  $("#repN").textContent = `${list.length}건`;
  $("#reports").innerHTML = list.map((r) => `<div class="li${S.repSel === r.id ? " on" : ""}" role="listitem" tabindex="0" data-rid="${esc(r.id)}"><span class="l"><span class="t1">${esc(repName(r.spot || {}))}</span></span><span class="r">${esc(r.status || "")}</span></div>`).join("")
    || `<p class="emp">아직 제보가 없습니다.</p>`;
  $("#reports").querySelectorAll("[data-rid]").forEach((x) => { const go = () => { S.repSel = x.dataset.rid; renderReports(); }; x.onclick = go; x.onkeydown = (ev) => { if (ev.key === "Enter") go(); }; });
  const r = list.find((x) => x.id === S.repSel), det = $("#repDetail");
  $("#repDel").hidden = !r; $("#repRv").hidden = !r;
  if (!r) { det.innerHTML = `<p class="note" style="margin:0">대원들이 보낸 장소 제보가 여기에 쌓입니다.</p>`; return; }
  const sp = r.spot || {}, nm = repName(sp), kv = (k, v) => v ? `<div class="kv"><span>${k}</span><span>${esc(v)}</span></div>` : "";
  $("#repRv").href = `https://map.kakao.com/link/roadview/${sp.lat},${sp.lon}`;
  det.innerHTML = `<p class="eb3">${esc(r.type || "제보")}${r.been ? " · 가 봄" : ""}</p><h2>${esc(nm)}</h2>${r.memo ? `<p class="full">${esc(r.memo)}</p>` : ""}
    <div class="phs">${(r.photos || []).filter((p) => /^data:image\//.test(p)).map((p) => `<img src="${esc(p)}" alt="제보 사진" title="눌러서 크게 보기">`).join("")}</div>
    ${kv("종류", KW[sp.kind] || sp.kind)}${kv("면적", sp.area_m2 ? Math.round(sp.area_m2).toLocaleString() + "㎡" : "")}${kv("차량 진입", sp.road)}${kv("주소", sp.address)}${kv("제보", `${r.name || ""} · ${fmt(r.at)}`)}
    <div class="stp"><span>상태</span><span class="cy"><button class="ar" type="button" data-d="-1" aria-label="상태 앞으로">◀</button><b>${esc(r.status || "새 제보")}</b><button class="ar" type="button" data-d="1" aria-label="상태 다음">▶</button></span></div>
    <p class="note">'거점 확정'으로 바꾸면 제보한 대원이 정찰병 칭호를 받습니다.</p>
    <div class="row"><a class="lnk" href="https://map.kakao.com/link/map/${encodeURIComponent(nm)},${sp.lat},${sp.lon}" target="_blank" rel="noopener">카카오맵에서 보기</a></div>`;
  det.querySelectorAll(".phs img").forEach((im) => im.onclick = () => im.classList.toggle("big"));
  det.querySelectorAll(".stp .ar").forEach((b) => b.onclick = () => {
    const k = REP_ST.indexOf(r.status), n = REP_ST[(Math.max(k, 0) + +b.dataset.d + REP_ST.length) % REP_ST.length];
    setRepStatus(r, n);
  });
}

/* ───── 레이브 공지 · 신청 ───── */
S.raves = []; S.raveApps = []; S.rvMode = "view"; // view | write | apply | apps
// 신청한 레이브(관리자는 전부)의 상세 주소를 불러온다
function addrAll() { if (!S.addr) S.addr = {}; for (const r of S.raves || []) if (S.admin || applied().includes(r.id)) loadAddr(r.id); }
const applied = () => { try { return JSON.parse(localStorage.getItem("da-rave-applied") || "[]"); } catch { return []; } };
function setRvMode(m) {
  S.rvMode = m;
  $("#rvDetail").hidden = m !== "view"; $("#rvForm").hidden = m !== "write"; $("#rvApply").hidden = m !== "apply"; $("#rvApps").hidden = m !== "apps";
  renderRaves();
  if (m === "apply") $("#apMsg").textContent = "";
}
function renderRaves() {
  const list = S.raves || [], ad = !!S.admin, done = applied();
  if (!list.find((r) => r.id === S.rvSel)) S.rvSel = list[0]?.id || null;
  const cnt = (id) => S.raveApps.filter((x) => x.rave === id).length;
  $("#rvN").textContent = `${list.length}건`;
  $("#rvList").innerHTML = list.map((r) => `<div class="li${S.rvSel === r.id ? " on" : ""}" role="listitem" tabindex="0" data-rv="${esc(r.id)}"><span class="l"><span class="t1">${esc(r.title)}</span></span><span class="r">${ad ? `신청 ${cnt(r.id)}` : done.includes(r.id) ? "신청 완료" : esc(r.date || fmt(r.createdAt))}</span></div>`).join("")
    || "";
  $("#rvList").hidden = !list.length;
  $("#rvList").querySelectorAll("[data-rv]").forEach((x) => { const go = () => { S.rvSel = x.dataset.rv; S.rvMode === "view" ? renderRaves() : setRvMode(S.rvMode === "apps" ? "apps" : "view"); }; x.onclick = go; x.onkeydown = (ev) => { if (ev.key === "Enter") go(); }; });
  const r = list.find((x) => x.id === S.rvSel), kv = (k, v) => v ? `<div class="kv"><span>${k}</span><span>${esc(v)}</span></div>` : "";
  const mine = r && done.includes(r.id);
  $("#rvDetail").innerHTML = r ? `<div class="rvinv"><h2>${esc(r.title)}</h2>${r.date ? `<p class="rvd">${esc(r.date)}</p>` : ""}${S.addr[r.id] ? `<p class="rvd addr">${esc(S.addr[r.id])}</p>` : r.place ? `<p class="rvd">${esc(r.place)}</p>` : ""}${r.body ? `<p class="full">${esc(r.body)}</p>` : ""}</div>${ad ? `<p class="note">${esc(r.by || "")} · ${esc(fmt(r.createdAt))} · 신청 ${cnt(r.id)}명${r.closed ? " · <b style=\"color:#c96a5a\">모집 종료</b>" : ""}</p><p class="note" id="popDiag"></p>` : ""}`
    : "";
  if (S.rvMode === "view") $("#rvDetail").hidden = !r;
  if (r) $("#rvApT").textContent = r.title;
  // 신청자 목록 (관리자)
  if (ad && r) {
    const apps = S.raveApps.filter((x) => x.rave === r.id);
    $("#rvApps").innerHTML = `<p class="eb3">신청자 ${apps.length}명</p><h2>${esc(r.title)}</h2>` + (apps.map((x) => `<div class="apl"><div class="top"><b>${esc(x.name)}</b><span><a href="tel:${esc((x.phone || "").replace(/[^0-9+]/g, ""))}">${esc(x.phone)}</a> <button class="x" data-apdel="${esc(x.id)}" type="button">지우기</button></span></div>${x.intro ? `<p class="in">${esc(x.intro)}</p>` : ""}<p class="note" style="margin:4px 0 0">${esc(fmt(x.createdAt))}</p></div>`).join("") || `<p class="note">아직 신청자가 없습니다.</p>`);
    $("#rvApps").querySelectorAll("[data-apdel]").forEach((b) => b.onclick = async () => {
      if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "정말?"; return; }
      try { await S.fb.deleteDoc(S.fb.doc(S.fb.db, "rave_apps", b.dataset.apdel)); toast("신청을 지웠습니다."); } catch (e) { toast("실패: " + (e.code || e.message)); }
    });
  }
  // 아래 버튼
  const m = S.rvMode;
  $("#rvWrite").hidden = !ad || m === "apply" || m === "apps"; $("#rvWrite").textContent = m === "write" ? (S.rvEditId ? "저장" : "올리기") : "공지 올리기";
  $("#rvEdit").hidden = !ad || m !== "view" || !r;
  $("#rvFormT").textContent = S.rvEditId ? "공지 수정" : "공지 올리기";
  $("#rvAppsBtn").hidden = !ad || !r || m === "write" || m === "apply"; $("#rvAppsBtn").textContent = m === "apps" ? "공지 보기" : `신청자 보기`;
  $("#rvDel").hidden = !ad || m === "apps" || m === "apply" || (m === "view" && !r); $("#rvDel").textContent = m === "write" ? "취소" : "지우기";
  $("#rvPop").hidden = !ad || m !== "view" || !r; if (r) $("#rvPop").textContent = r.popup ? "팝업 내리기" : "팝업 띄우기";
  $("#rvClose").hidden = !ad || m !== "view" || !r; if (r) $("#rvClose").textContent = r.closed ? "모집 재개" : "모집 종료";
  $("#rvJoin").hidden = !r || (ad && m !== "apply") || (mine && m !== "apply") || m === "write" || m === "apps";
  $("#rvJoin").textContent = m === "apply" ? "신청 보내기" : r && r.closed ? "모집 종료" : "신청하기";
  $("#rvJoin").disabled = !!(r && r.closed);
  if (!ad && m === "apply") { $("#rvDel").hidden = false; $("#rvDel").textContent = "취소"; }
}
const rvFill = (r) => { $("#rvTitle").value = r?.title || ""; $("#rvDate").value = r?.date || ""; $("#rvPlace").value = r?.place || ""; $("#rvAddr").value = (r && S.addr[r.id]) || ""; $("#rvBody").value = r?.body || ""; $("#rvPopOn").checked = r ? !!r.popup : true; };
$("#rvEdit").addEventListener("click", () => { const r = S.raves.find((x) => x.id === S.rvSel); if (!r) return; S.rvEditId = r.id; rvFill(r); setRvMode("write"); });
$("#rvWrite").addEventListener("click", async () => {
  if (S.rvMode !== "write") { S.rvEditId = null; rvFill(null); return setRvMode("write"); }
  const title = $("#rvTitle").value.trim(); if (!title) return toast("제목을 적어 주십시오.");
  const data = { title, date: $("#rvDate").value.trim(), place: $("#rvPlace").value.trim(), body: $("#rvBody").value.trim(), popup: $("#rvPopOn").checked };
  const { db, doc, addDoc, updateDoc, collection, serverTimestamp } = S.fb;
  try {
    if (S.rvEditId) { await updateDoc(doc(db, "raves", S.rvEditId), data); S.rvSel = S.rvEditId; toast("공지를 고쳤습니다."); }
    else { const ref = await addDoc(collection(db, "raves"), { ...data, by: myName(), createdAt: serverTimestamp() }); S.rvSel = ref.id; toast("레이브 공지를 올렸습니다."); }
    const addr = $("#rvAddr").value.trim(), id = S.rvSel;
    if (addr !== (S.addr[id] || "")) {
      await S.fb.setDoc(doc(db, "rave_secret", id), { addr });
      if (addr) S.addr[id] = addr; else delete S.addr[id];
    }
    S.rvEditId = null; rvFill(null); setRvMode("view");
  } catch (e) { toast("저장 실패: " + (e.code || e.message)); }
});
$("#rvAppsBtn").addEventListener("click", () => setRvMode(S.rvMode === "apps" ? "view" : "apps"));
$("#rvJoin").addEventListener("click", async () => {
  if (S.rvMode !== "apply") return setRvMode("apply");
  const r = S.raves.find((x) => x.id === S.rvSel); if (!r) return;
  $("#rvJoin").disabled = true;
  try {
    await applyRave(r, $("#apName").value.trim(), $("#apPhone").value.trim(), $("#apIntro").value.trim());
    for (const id of ["apName", "apPhone", "apIntro"]) $("#" + id).value = "";
    setRvMode("view"); renderRavePop(); toast("신청했습니다. 레이브에서 만납시다.");
  } catch (e) { $("#apMsg").textContent = e.message || "신청 실패: " + e.code; }
  $("#rvJoin").disabled = false;
});
$("#rvDel").addEventListener("click", async (e) => {
  if (S.rvMode === "write" || S.rvMode === "apply") { S.rvEditId = null; return setRvMode("view"); }
  const b = e.currentTarget, r = S.raves.find((x) => x.id === S.rvSel); if (!r) return;
  if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "정말 지우기?"; setTimeout(() => { delete b.dataset.armed; renderRaves(); }, 4000); return; }
  delete b.dataset.armed;
  try { await S.fb.deleteDoc(S.fb.doc(S.fb.db, "raves", r.id)); toast("공지를 지웠습니다."); } catch (er) { toast("지우기 실패: " + (er.code || er.message)); }
});
// 모집 종료 / 재개 (관리자)
$("#rvClose").addEventListener("click", async () => {
  const r = S.raves.find((x) => x.id === S.rvSel); if (!r) return;
  try { await S.fb.updateDoc(S.fb.doc(S.fb.db, "raves", r.id), { closed: !r.closed }); toast(r.closed ? "모집을 다시 엽니다." : "모집을 종료했습니다. 더 이상 신청을 받지 않습니다."); } catch (er) { toast("실패: " + (er.code || er.message)); }
});
$("#rvPop").addEventListener("click", async () => {
  const r = S.raves.find((x) => x.id === S.rvSel); if (!r) return;
  try { await S.fb.updateDoc(S.fb.doc(S.fb.db, "raves", r.id), { popup: !r.popup }); toast(r.popup ? "팝업을 내렸습니다." : "팝업으로 띄웠습니다."); } catch (er) { toast("실패: " + (er.code || er.message)); }
});
// 신청 저장 (레이브 탭과 팝업이 같이 씀)
async function applyRave(r, name, phone, intro) {
  if (r.closed) throw new Error("모집이 종료되었습니다.");
  const digits = phone.replace(/[^0-9]/g, "");
  if (!name) throw new Error("이름을 적어 주십시오.");
  if (digits.length < 9 || digits.length > 12) throw new Error("전화번호를 확인해 주십시오.");
  if (!S.fb) throw new Error("지금은 신청을 받을 수 없습니다.");
  const { db, addDoc, setDoc, doc, collection, serverTimestamp } = S.fb;
  const uid = await raveUid();
  const data = { rave: r.id, raveTitle: r.title, name, phone, intro, uid: uid || "", createdAt: serverTimestamp() };
  let already = false; // 다른 기기에서 같은 계정으로 이미 신청했으면 다시 쓰지 않는다
  if (uid && !S.admin) { try { await S.fb.getDoc(doc(db, "rave_secret", r.id)); already = true; } catch {} }
  if (uid && !already) await setDoc(doc(db, "rave_apps", r.id + "_" + uid), data);
  else await addDoc(collection(db, "rave_apps"), data);
  try { localStorage.setItem("da-rave-applied", JSON.stringify([...new Set([...applied(), r.id])])); } catch {}
  await loadAddr(r.id);
}
// 신청자 확인용 계정: 구글 로그인이 있으면 그것, 없으면 익명 계정 (안 되면 빈칸)
async function raveUid() {
  if (S.user) return S.user.uid;
  const a = S.fb.auth;
  if (a.currentUser?.isAnonymous) return a.currentUser.uid;
  try { const c = await S.fb.signInAnonymously(a); return c.user.uid; } catch { return ""; }
}
// 상세 주소: 신청한 사람(과 관리자)만 읽을 수 있다
async function loadAddr(id) {
  if (!S.fb || !S.fb.auth.currentUser) return;
  try {
    const d = await S.fb.getDoc(S.fb.doc(S.fb.db, "rave_secret", id));
    const v = d.exists() ? (d.data().addr || "") : "";
    if (v === (S.addr[id] || "")) return;
    if (v) S.addr[id] = v; else delete S.addr[id];
  } catch { return; }
  renderRaves();
  const box = $("#dmNote"), r = (S.raves || []).find((x) => x.id === id);
  if (r && !box.hidden && box.dataset.id === id && !$("#rpInfo").hidden) rpInfoFill(r);
}
// 공지 팝업: 접속할 때마다 가운데에 뜬다. '오늘 하루 보지 않기'를 누른 날만 안 뜬다
const todayKey = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
function renderRavePop() {
  const r = (S.raves || []).find((x) => x.popup), box = $("#dmNote");
  let skip = ""; try { skip = localStorage.getItem("da-ravepop-day3") || ""; } catch {}
  if (!r || S.rpClosed || skip === todayKey() + ":" + r.id) { box.hidden = true; return; }
  if (box.hidden && applied().includes(r.id)) return; // 이미 신청한 사람에게는 다시 띄우지 않는다
  if (!$("#boot").hidden && !document.documentElement.classList.contains("noboot")) { setTimeout(renderRavePop, 400); return; } // 접속 화면이 끝난 뒤에
  if (!box.hidden && box.dataset.id === r.id) return;
  box.dataset.id = r.id;
  $("#rpT").textContent = r.title;
  rpInfoFill(r);
  const done = applied().includes(r.id);
  $("#rpForm").hidden = true; $("#ppMsg").textContent = "";
  $("#rpGo").disabled = done || !!r.closed; $("#rpGo").textContent = done ? "신청 완료" : r.closed ? "모집 종료" : "지금 등록하세요"; $("#rpGo").classList.toggle("blink", !done && !r.closed);
  box.hidden = false; box.dataset.at = Date.now();
}
function rpInfoFill(r) {
  const line = (v, c) => v ? `<p class="rpd${c ? " " + c : ""}">${esc(v)}</p>` : "", main = r.popLine || r.body, ad = S.addr[r.id];
  $("#rpInfo").innerHTML = line(r.date) + (ad ? line(ad, "addr") : line(r.place)) + (main ? `<p class="body">${esc(main)}</p>` : "") + (r.popNote ? `<p class="rpsm">${esc(r.popNote)}</p>` : "");
}
const rpFresh = () => Date.now() - (+$("#dmNote").dataset.at || 0) < 800;
$("#rpGo").addEventListener("click", async () => {
  if (rpFresh()) return;
  const r = S.raves.find((x) => x.id === $("#dmNote").dataset.id); if (!r || r.closed) return;
  if ($("#rpForm").hidden) { $("#rpForm").hidden = false; $("#rpGo").classList.remove("blink"); $("#rpGo").textContent = "신청 보내기"; $("#rpInfo").hidden = true; return; }
  $("#rpGo").disabled = true;
  try {
    await applyRave(r, $("#ppName").value.trim(), $("#ppPhone").value.trim(), $("#ppIntro").value.trim());
    for (const id of ["ppName", "ppPhone", "ppIntro"]) $("#" + id).value = "";
    $("#rpForm").hidden = true; $("#rpInfo").hidden = false; $("#rpGo").textContent = "신청 완료";
    $("#ppMsg").textContent = "신청했습니다. 레이브에서 만납시다."; renderRaves();
  } catch (e) { $("#ppMsg").textContent = e.message || "신청 실패: " + e.code; $("#rpGo").disabled = false; }
});
$("#rpX").addEventListener("click", () => { if (rpFresh()) return; S.rpClosed = true; $("#dmNote").hidden = true; });
$("#rpToday").addEventListener("click", () => { if (rpFresh()) return; try { localStorage.setItem("da-ravepop-day3", todayKey() + ":" + $("#dmNote").dataset.id); } catch {} S.rpClosed = true; $("#dmNote").hidden = true; });
// 점검 줄(임시): 관리자 레이브 화면의 공지 아래에 팝업 상태를 보여 준다
setInterval(() => {
  const el = document.getElementById("popDiag"); if (!el || !el.offsetParent) return;
  let day = "없음", ls = "ok"; try { day = localStorage.getItem("da-ravepop-day3") || "없음"; } catch (e) { ls = "막힘"; }
  const r = (S.raves || []).find((x) => x.popup), box = $("#dmNote"), cs = getComputedStyle(box);
  el.textContent = `팝업 점검 · 대상 ${r ? "있음" : "없음"} · 오늘숨김 ${day === "없음" ? "없음" : (r && day === todayKey() + ":" + r.id ? "걸림" : "다른 날")} · 닫음 ${S.rpClosed ? "예" : "아니오"} · 저장소 ${ls} · 접속화면 ${$("#boot").hidden ? "끝" : "중"} · 창 ${box.hidden ? "숨김" : "열림"} · 표시 ${cs.display}/${cs.visibility}/${cs.opacity}`;
}, 500);
addEventListener("pageshow", (e) => { if (e.persisted) { S.rpClosed = false; renderRavePop(); } });

/* ───── 접속 화면과 바탕화면 ───── */
function renderDesk() {
  const u = S.user, me = $("#deskMe span");
  if (me) me.textContent = u ? (S.profile?.nick || "내 프로필") : "구글로 등록";
  $("#deskWho").textContent = u ? `접속자 ${myName()}${S.admin ? " · 관리자" : ""}` : "익명으로 접속했습니다. 구글로 등록하면 광장과 탐사 검색을 쓸 수 있습니다.";
}
function setTask(minimized) {
  const t = $("#taskBtn"), names = { square: "광장", explore: "탐사", bunker: "벙커", chronicle: "신념", roundtable: "원탁" };
  t.hidden = !S.lastView; t.textContent = S.lastView ? `▢ ${names[S.lastView]}` : "";
  t.style.opacity = minimized || document.body.classList.contains("on-desk") ? ".7" : "1";
}
$("#taskBtn").addEventListener("click", () => { location.hash = document.body.classList.contains("on-desk") ? S.lastView : "min"; });
$("#winMin").addEventListener("click", () => { location.hash = "min"; });
$("#winClose").addEventListener("click", () => { S.lastView = null; location.hash = "desktop"; });
$("#winMax").addEventListener("click", () => { $("#win").classList.toggle("restored"); setTimeout(() => EX.render(), 50); });
// 페이지 내용을 창 안으로 옮깁니다
for (const sel of [".scene", "main", "footer"]) { const el = document.querySelector(`body > ${sel}`); if (el) $("#winBody").appendChild(el); }
{ const h = document.querySelector("body > header"); if (h) document.querySelector("#win .titlebar").appendChild(h); }
function drawDeskBg() { const src = $("#sceneSvg"); if (src) $("#deskBg").innerHTML = src.innerHTML; }
setInterval(() => { const d = new Date(); $("#deskClock").textContent = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }, 1000);
document.querySelectorAll(".ico").forEach((b) => b.addEventListener("click", () => {
  const g = b.dataset.go;
  if (g === "guide") return guide.showModal();
  if (g === "me") return S.user ? openReg(false) : login();
  location.hash = g;
}));
$("#toDesk").addEventListener("click", () => { location.hash = "desktop"; });
$("#toDesk").addEventListener("keydown", (e) => { if (e.key === "Enter") location.hash = "desktop"; });
async function bootScreen() {
  if (location.hash && location.hash !== "#desktop") { $("#boot").hidden = true; return; }
  const box = $("#boot"), log = $("#bootLog"); box.hidden = false;
  let skip = false; const stop = () => { skip = true; }; box.addEventListener("click", stop); addEventListener("keydown", stop, { once: true });
  const wait = (ms) => new Promise((ok) => setTimeout(ok, skip ? 0 : ms));
  const add = async (html, ms = 260, cls = "ln") => { const p = document.createElement("div"); p.className = cls; p.innerHTML = html; log.appendChild(p); await wait(ms); return p; };
  const nb = innerWidth < 600 ? 8 : 16, hex = () => Array.from({ length: 6 }, (_, i) => `<div><span class="dim">${(i * nb).toString(16).padStart(8, "0")}</span>  ${Array.from({ length: nb }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join(" ")}</div>`).join("");
  const onion = "dpmnapclps7xq4k2vz6hwr3ty5ub8nme2jd4fo9ls6ica1gxwqtr7yd.onion";
  // 1장: 접속 과정을 한 화면에 모두
  await add(`<span class="dim">Tor 0.4.9 · 이 연결은 기록되지 않습니다</span>`, 280);
  await add(`<span class="hot">$</span> torsocks connect ${onion.slice(0, 30)}…`, 300);
  await add(`<span class="hot">&gt;</span> 디렉터리 서버에 합의 문서를 요청합니다 … 수신`, 240);
  for (const [i, n] of [["1", "가드 노드"], ["2", "중계 노드"], ["3", "히든 서비스 랑데부"]]) await add(`<span class="hot">&gt;</span> 회로를 만듭니다 [${i}/3] ${n} … 연결`, 220);
  await add(`<span class="hot">&gt;</span> 핸드셰이크 ntor v3`, 120);
  await add(hex(), 380, "hex");
  await add(`<span class="hot">&gt;</span> 히든 서비스 서술자를 확인합니다 … 확인`, 300);
  await add(`<span class="dim">회로 · 4홉</span>`, 160);
  const hops = [["이 브라우저", ""], ["가드 노드", "비공개"], ["중계 노드", "비공개"], ["중계 노드", "비공개"], [onion.slice(0, 22) + "….onion", "생존자 레이빙 네트워크"]];
  await add(hops.map(([x, y], i) => `<span class="${i === hops.length - 1 ? "hot" : ""}">■ ${x}</span> <span class="dim">${y}</span>`).join(`<span class="dim"> ─ </span>`), 300);
  await add(`<div class="t">! 경고</div>이 주소는 검색되지 않습니다.<br>초대받은 사람만 이 문을 압니다.<br>들어간 뒤의 기록은 밖으로 나가지 않습니다.`, 1200, "warn");
  // 2장: 입구
  log.innerHTML = "";
  if (skip) { box.hidden = true; renderRavePop(); return; }
  await add(`<div class="dim" style="letter-spacing:.3em;font-size:12px;margin-bottom:24px">CONNECTION SECURED · 4 HOPS</div><div class="big">Dopamine<br>Apocalypse</div><div style="margin-top:24px;color:#a9a69d">${S.user ? esc(myName()) + " 님, " : ""}생존자 레이빙 네트워크에 접속했습니다.</div><button class="btn p" type="button" id="bootIn">입장합니다</button><div class="dim" style="font-size:11px;margin-top:36px">${onion}</div>`, 0, "gate");
  await new Promise((ok) => { $("#bootIn").addEventListener("click", ok, { once: true }); setTimeout(ok, 8000); });
  box.hidden = true; log.innerHTML = "";
  renderRavePop();
}

/* ───── 새 버전 알림 ───── */
{
  const mine = (document.querySelector('script[src^="app.js"]')?.getAttribute("src").split("v=")[1]) || "";
  const check = async () => {
    try {
      const v = (await (await fetch("version.txt?t=" + Date.now(), { cache: "no-store" })).text()).trim();
      let tried = ""; try { tried = sessionStorage.getItem("da-ver-tried") || ""; } catch {}
      // 새 버전으로 한 번 새로고침했는데도 아직 예전 화면이 오면(서버 캐시) 다시 새로고침하지 않는다
      if (v && mine && v !== mine && tried !== v) {
        try { sessionStorage.setItem("da-ver-tried", v); } catch {}
        // 아무것도 쓰는 중이 아니면 바로 새로고침 (Daily Anatomy처럼), 쓰는 중이면 안내만
        const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "") || $("#mtEditor")?.dataset.dirty === "1" || document.querySelector("dialog[open]");
        if (!typing) return location.replace(location.pathname + "?v=" + v + (/[?&]debug/.test(location.search) ? "&debug" : "") + location.hash);
        if ($("#newVer")) return;
        const b = document.createElement("div");
        b.id = "newVer"; b.className = "toast win on"; b.style.bottom = "70px";
        b.innerHTML = `사이트가 업데이트됐습니다. <button class="btn sm" type="button">새로고침</button>`;
        b.querySelector("button").onclick = () => location.replace(location.pathname + "?v=" + v + location.hash);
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
  window.DA = { S, toast, esc, fmt, login, openReg, bunker: BK }; EX.wire(); SO.wire();
  drawScene(); drawDeskBg(); bootScreen(); route(); renderAuth(); renderNotes(); renderPosts(); renderChronicle();
  if (!firebaseConfig) return;
  try {
    const [app, auth, fs] = await Promise.all([import(FB + "firebase-app.js"), import(FB + "firebase-auth.js"), import(FB + "firebase-firestore.js")]);
    const a = app.initializeApp(firebaseConfig);
    S.fb = { ...auth, ...fs, auth: auth.getAuth(a), db: fs.getFirestore(a) };
  } catch (e) { console.error(e); toast("Firebase를 불러오지 못했습니다."); return; }
  const { db, auth, onAuthStateChanged, onSnapshot, doc, collection, query, orderBy, limit, setDoc, serverTimestamp } = S.fb;
  S.bans = new Set(); S.profilesAll = {};
  const applyProfiles = () => { S.profiles = Object.fromEntries(Object.entries(S.profilesAll).filter(([id]) => !S.bans.has(id))); drawMap(); renderProfile(); };
  onSnapshot(collection(db, "profiles"), (q) => { S.profilesAll = Object.fromEntries(q.docs.map((d) => [d.id, d.data()])); applyProfiles(); }, () => {});
  onSnapshot(collection(db, "bans"), (q) => {
    S.bans = new Set(q.docs.map((d) => d.id)); applyProfiles(); renderUsers();
    const u = S.user;
    if (u && S.bans.has(u.uid) && !((u.email || "").toLowerCase() === OWNER_EMAIL.toLowerCase() && u.emailVerified)) kickOut();
  }, () => {});
  function kickOut() {
    S.fb.signOut(auth).catch(() => {});
    const d = $("#banned"); if (d && !d.open) d.showModal();
  }
  $("#bannedOk").onclick = () => $("#banned").close();
  const gotRaves = (q) => { const first = !S.raves.length; S.raves = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderRaves(); renderRavePop(); if (first) addrAll(); };
  const ravesQ = query(collection(db, "raves"), orderBy("createdAt", "desc"), limit(50));
  onSnapshot(ravesQ, gotRaves, (e) => console.warn("공지 실시간 연결 실패", e?.code));
  // 실시간 연결이 막히는 브라우저를 위해 한 번 더 직접 읽어 온다
  if (S.fb.getDocs) setTimeout(() => { if (!S.raves.length) S.fb.getDocs(ravesQ).then(gotRaves, (e) => console.warn("공지 읽기 실패", e?.code)); }, 2500);
  onSnapshot(doc(db, "chronicle", "main"), (d) => {
    S.chronicleSaved = d.exists();
    if (d.exists()) S.chronicle = normalize(d.data());
    renderChronicle();
  }, () => {});
  renderAuth();
  onAuthStateChanged(auth, async (u) => {
    if (u && u.isAnonymous) { u = null; setTimeout(addrAll, 0); }
    else if (u) setTimeout(addrAll, 1500);
    stopAll(); S.user = u; S.profile = null; S.admin = false; S.meCrew = null; S.hub = null; S.botlog = []; S.scribbles = []; S.posts = []; S.agenda = []; S.meetings = []; S.decisions = []; S.users = []; S.admins = new Set();
    document.body.classList.remove("is-admin");
    renderAuth(); renderNotes(); renderPosts(); renderChronicle(); route();
    EX.stop(); EX.render(); SO.stop(); BK.stop(); BK.render();
    if (!u) return;
    const ownerAcc = (u.email || "").toLowerCase() === OWNER_EMAIL.toLowerCase() && u.emailVerified;
    if (!ownerAcc) {
      const bd = await S.fb.getDoc(doc(db, "bans", u.uid)).catch(() => null);
      if (bd?.exists()) return kickOut();
    }
    EX.start(); EX.render(); SO.start(); BK.start();
    setDoc(doc(db, "users", u.uid), { name: u.displayName || "", email: u.email || "", photo: u.photoURL || "", lastSeen: serverTimestamp() }, { merge: true }).catch(() => {});
    S.fb.getDoc(doc(db, "profiles", u.uid)).then((d) => {
      S.profile = d.exists() ? d.data() : null; renderAuth(); renderDesk();
      if (!S.profile?.nick) openReg(true);
    }).catch(() => {});
    S.fb.getDoc(doc(db, "users", u.uid)).then((d) => { S.meCrew = d.data()?.crewId || null; S.myReal = d.data()?.realName || ""; S.hub = null; S.sel = null; drawMap(); renderProfile(); }).catch(() => {});
    S.unsubs.push(onSnapshot(query(collection(db, "square"), orderBy("createdAt", "desc"), limit(300)), (q) => {
      S.posts = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderPosts();
    }, (e) => toast("광장을 불러오지 못했습니다: " + e.code)));
    const isOwner = (u.email || "").toLowerCase() === OWNER_EMAIL.toLowerCase() && u.emailVerified;
    const setAdmin = (on) => {
      if (on === S.admin) return;
      S.admin = on; document.body.classList.toggle("is-admin", on); if (on) addrAll();
      renderAuth(); renderNotes(); renderPosts(); renderChronicle(); route();
      if (on) startAdmin();
      renderDesk();
      EX.admin(on);
    };
    if (isOwner) setAdmin(true);
    else S.unsubs.push(onSnapshot(doc(db, "admins", u.uid), (d) => setAdmin(d.exists()), () => setAdmin(false)));
  });
  function startAdmin() {
    S.unsubs.push(onSnapshot(query(collection(db, "scribbles"), orderBy("createdAt", "desc"), limit(400)), (q) => {
      S.scribbles = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderNotes();
    }, (e) => toast("낙서를 불러오지 못했습니다: " + e.code)));
    S.unsubs.push(onSnapshot(query(collection(db, "rave_apps"), orderBy("createdAt", "desc"), limit(500)), (q) => { S.raveApps = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderRaves(); }, () => {}));
    S.unsubs.push(onSnapshot(query(collection(db, "plans"), orderBy("updatedAt", "desc")), (q) => { S.plans = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderPlans(); }, (e) => toast("계획을 불러오지 못했습니다: " + e.code)));
    S.unsubs.push(onSnapshot(query(collection(db, "agenda"), orderBy("createdAt", "desc")), (q) => { S.agenda = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderAgenda(); }, (e) => toast("안건을 불러오지 못했습니다: " + e.code)));
    S.unsubs.push(onSnapshot(query(collection(db, "meetings"), orderBy("createdAt", "desc")), (q) => { S.meetings = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderMeetings(); renderDecisions(); }, (e) => toast("회의록을 불러오지 못했습니다: " + e.code)));
    S.unsubs.push(onSnapshot(query(collection(db, "decisions"), orderBy("createdAt", "desc")), (q) => { S.decisions = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderDecisions(); }, () => {}));
    S.unsubs.push(onSnapshot(collection(db, "users"), (q) => { S.users = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderUsers(); }));
    S.unsubs.push(onSnapshot(collection(db, "admins"), (q) => { S.admins = new Set(q.docs.map((d) => d.id)); renderUsers(); }));
    S.unsubs.push(onSnapshot(query(collection(db, "botlog"), orderBy("at", "desc"), limit(15)), (q) => { S.botlog = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderBotlog(); }, () => {}));
    S.unsubs.push(onSnapshot(query(collection(db, "reports"), orderBy("at", "desc"), limit(200)), (q) => { S.reports = q.docs.map((d) => ({ id: d.id, ...d.data() })); renderReports(); }, () => {}));
    renderAgenda(); renderMeetings(); renderDecisions(); renderUsers(); renderBotlog();
  }
}
boot();
