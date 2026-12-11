// 광장: 생존자 지도(나를 가운데 둔 관계도), 생존자 찾기, 친구 요청·수락, 관계 선
// app.js가 window.DA = { S, toast, esc, fmt, login, openReg } 를 넘겨 줍니다.
const D = () => window.DA;
const $ = (s) => document.querySelector(s);
export const TYPES = ["친구", "가족", "연인", "부부", "동료"];
const STYLE = {
  "친구": { c: "#f4f4f2", w: 2, dash: "" },
  "가족": { c: "#f4f4f2", w: 6, dash: "", inner: true },
  "연인": { c: "#8FCB63", w: 2.5, dash: "8 5" },
  "부부": { c: "#8FCB63", w: 4, dash: "" },
  "동료": { c: "#a6a8ae", w: 2, dash: "2 5" },
  "창립": { c: "#f4f4f2", w: 3, dash: "" },
  "요청 중": { c: "#5c5e65", w: 2, dash: "4 4" }
};
const FIELDS = [["prevJob", "멸망 이전의 직업"], ["role", "현재의 역할"], ["tools", "주로 쓰는 도구"], ["food", "좋아하는 음식"], ["hobby", "취미"], ["bio", "한마디"]];
const pairId = (a, b) => [a, b].sort().join("_");

const G = { rels: [], unsub: null, hub: null, sel: null, q: "", bq: "", tab: "map" };

/* ───── 사람(노드) 모으기 ───── */
function people() {
  const { S } = D(), out = new Map();
  for (const [uid, p] of Object.entries(S.profiles || {})) if (p.nick) out.set(uid, { id: uid, uid, label: p.nick, prof: p });
  for (const c of S.chronicle.crew || []) {
    const id = c.uid || "crew:" + c.id;
    const cur = out.get(id) || { id, uid: c.uid || null, label: c.name, prof: null };
    cur.crew = c; out.set(id, cur);
  }
  return out;
}
function edges(P) {
  const { S } = D(), out = [], me = S.user?.uid;
  const crewNode = (cid) => { const c = (S.chronicle.crew || []).find((x) => x.id === cid); return c ? (c.uid || "crew:" + c.id) : null; };
  for (const l of S.chronicle.links || []) {
    const a = crewNode(l.from), b = crewNode(l.to);
    if (a && b && P.has(a) && P.has(b)) out.push({ a, b, type: "창립", label: l.label || "" });
  }
  for (const r of G.rels) {
    const [a, b] = r.users; if (!P.has(a) || !P.has(b)) continue;
    if (r.type) out.push({ a, b, type: r.type, label: r.type, rel: r });
    else if (r.pending && (a === me || b === me)) out.push({ a, b, type: "요청 중", label: "요청 중", rel: r });
  }
  return out;
}
function hubId(P) {
  const me = D().S.user?.uid;
  if (G.hub && P.has(G.hub)) return G.hub;
  if (me && P.has(me)) return me;
  const first = (D().S.chronicle.crew || []).find((c) => c.core);
  return first ? (first.uid || "crew:" + first.id) : P.keys().next().value;
}

/* ───── 배치: 가운데 + 둘레 고리 ───── */
function layout(W, H, P, E, hub) {
  const adj = {}, pos = {}, cx = W / 2, cy = H / 2, ring = Math.min(W, H) * 0.3;
  for (const e of E) { (adj[e.a] ||= []).push(e.b); (adj[e.b] ||= []).push(e.a); }
  if (!hub) return pos;
  pos[hub] = { x: cx, y: cy, a: -Math.PI / 2 };
  const first = [...new Set(adj[hub] || [])];
  first.forEach((k, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / Math.max(first.length, 1); pos[k] = { x: cx + ring * Math.cos(a), y: cy + ring * Math.sin(a), a }; });
  let frontier = first, depth = 1;
  while (frontier.length && depth < 3) {
    const next = [];
    for (const id of frontier) {
      const kids = [...new Set(adj[id] || [])].filter((k) => !pos[k] && !next.includes(k));
      kids.forEach((k, i) => { const base = pos[id], a = base.a + (i - (kids.length - 1) / 2) * Math.max(0.22, 0.8 / depth), d = ring * (1 + 0.72 * depth); pos[k] = { x: cx + d * Math.cos(a), y: cy + d * Math.sin(a), a }; next.push(k); });
    }
    frontier = next; depth++;
  }
  if (G.sel && P.has(G.sel) && !pos[G.sel]) pos[G.sel] = { x: W - 70, y: 40, a: 0, loose: true };
  for (const p of Object.values(pos)) { p.x = Math.max(56, Math.min(W - 56, p.x)); p.y = Math.max(28, Math.min(H - 28, p.y)); }
  return pos;
}

/* ───── 그리기 ───── */
export function draw() {
  const svg = $("#mapSvg"); if (!svg) return;
  const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
  const { esc, S } = D(), P = people(), E = edges(P), hub = hubId(P), pos = layout(W, H, P, E, hub), me = S.user?.uid;
  let s = "";
  for (const e of E) {
    const a = pos[e.a], b = pos[e.b]; if (!a || !b) continue;
    const st = STYLE[e.type] || STYLE["친구"];
    let d;
    if (e.a === hub || e.b === hub) d = `M${a.x},${a.y} L${b.x},${b.y}`;
    else {
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; let vx = mx - W / 2, vy = my - H / 2, L = Math.hypot(vx, vy);
      if (L < 1) { vx = -(b.y - a.y); vy = b.x - a.x; L = Math.hypot(vx, vy) || 1; }
      const k = Math.min(W, H) * 0.4; d = `M${a.x},${a.y} Q${mx + vx / L * k},${my + vy / L * k} ${b.x},${b.y}`;
    }
    s += `<path d="${d}" fill="none" stroke="${st.c}" stroke-width="${st.w}" stroke-dasharray="${st.dash}"/>`;
    if (st.inner) s += `<path d="${d}" fill="none" stroke="#1c1d20" stroke-width="2"/>`;
    if (e.type !== "창립" && e.label && W > 360) {
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, w = e.label.length * 13 + 10;
      s += `<rect x="${mx - w / 2}" y="${my - 10}" width="${w}" height="18" fill="#1c1d20"/><text x="${mx}" y="${my + 4}" fill="${st.c === "#5c5e65" ? "#a6a8ae" : st.c}" font-size="12" text-anchor="middle">${esc(e.label)}</text>`;
    }
  }
  for (const [id, q] of Object.entries(pos)) {
    const p = P.get(id); if (!p) continue;
    const isHub = id === hub, w = Math.max(84, p.label.length * 17 + 30) + (isHub ? 16 : 0), h = isHub ? 48 : 36;
    s += `<g class="node${G.sel === id ? " sel" : ""}" tabindex="0" role="button" aria-label="${esc(p.label)}" data-id="${esc(id)}">
      ${isHub ? `<rect x="${q.x - w / 2 - 6}" y="${q.y - h / 2 - 6}" width="${w + 12}" height="${h + 12}" fill="none" stroke="#a6a8ae" stroke-width="2" stroke-dasharray="3 3"/>` : ""}
      <rect class="box" x="${q.x - w / 2}" y="${q.y - h / 2}" width="${w}" height="${h}" fill="${isHub ? "#f4f4f2" : "#1c1d20"}" stroke="${q.loose ? "#a6a8ae" : "#f4f4f2"}" stroke-width="${isHub ? 3 : 2}" ${q.loose ? 'stroke-dasharray="4 3"' : ""}/>
      <text x="${q.x}" y="${q.y + 5}" fill="${isHub ? "#1c1d20" : "#f4f4f2"}" font-size="${isHub ? 17 : 15}" font-weight="700" text-anchor="middle">${esc(p.label)}</text>
      ${id === me ? `<rect x="${q.x + w / 2 - 14}" y="${q.y - h / 2 - 12}" width="28" height="20" fill="#1c1d20" stroke="#f4f4f2" stroke-width="2"/><text x="${q.x + w / 2}" y="${q.y - h / 2 + 3}" fill="#f4f4f2" font-size="12" text-anchor="middle">나</text>` : ""}</g>`;
  }
  svg.innerHTML = s;
  svg.querySelectorAll(".node").forEach((g) => {
    const pick = () => { G.sel = g.dataset.id; G.hub = g.dataset.id; draw(); panel(); };
    g.addEventListener("click", pick);
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
  });
  renderRequests(); renderSearch(); renderBook();
}

/* ───── 관계 ───── */
function relWith(uid) { const me = D().S.user?.uid; return me ? G.rels.find((r) => r.id === pairId(me, uid)) : null; }
async function relAct(act, uid, type) {
  const { S, toast } = D(), { db, doc, setDoc, updateDoc, deleteDoc, serverTimestamp } = S.fb, me = S.user.uid, id = pairId(me, uid), ref = doc(db, "relations", id), r = relWith(uid);
  try {
    if (act === "add") await setDoc(ref, { users: [me, uid].sort(), type: null, pending: { type, from: me }, since: null, updatedAt: serverTimestamp() });
    if (act === "accept") await updateDoc(ref, { type: r.pending.type, pending: null, since: r.since || new Date().toISOString().slice(0, 10), updatedAt: serverTimestamp() });
    if (act === "decline") r.type ? await updateDoc(ref, { pending: null, updatedAt: serverTimestamp() }) : await deleteDoc(ref);
    if (act === "change") await updateDoc(ref, { pending: { type, from: me }, updatedAt: serverTimestamp() });
    if (act === "cut") await deleteDoc(ref);
    toast({ add: "요청을 보냈습니다. 상대가 수락하면 선이 이어집니다.", accept: "관계가 이어졌습니다.", decline: "요청을 거절했습니다.", change: "관계 변경을 요청했습니다. 상대가 수락하면 바뀝니다.", cut: "관계를 끊었습니다." }[act]);
  } catch (e) { toast("실패: " + (e.code || e.message)); }
}
function relControls(uid) {
  const { S, esc } = D(), me = S.user?.uid;
  if (!me) return `<p class="note">구글로 등록하면 친구 추가를 할 수 있습니다.</p>`;
  if (uid === me) return `<div class="row"><button class="btn sm" id="editMe" type="button">내 프로필 고치기</button></div>`;
  const r = relWith(uid), sel = (id, cur) => `<select id="${id}" style="background:#111214;border:2px solid var(--mid);padding:6px;font-size:16px">${TYPES.map((t) => `<option${t === cur ? " selected" : ""}>${t}</option>`).join("")}</select>`;
  if (!r) return `<div class="row">${sel("relType", "친구")}<button class="btn sm" data-ra="add" type="button">친구 추가</button></div>`;
  let h = r.type ? `<p style="margin:6px 0">나와의 관계: <b>${esc(r.type)}</b>${r.since ? ` <span class="note">· ${esc(r.since)}부터</span>` : ""}</p>` : "";
  if (r.pending && r.pending.from === me) h += `<div class="row"><span class="note">'${esc(r.pending.type)}' 요청 보냄 · 수락을 기다리는 중</span><button class="btn sm" data-ra="decline" type="button">요청 취소</button></div>`;
  else if (r.pending) h += `<div class="row"><span>'${esc(r.pending.type)}'(으)로 이어지자는 요청이 왔습니다</span><button class="btn sm" data-ra="accept" type="button">수락</button><button class="btn sm" data-ra="decline" type="button">거절</button></div>`;
  if (r.type && !r.pending) h += `<div class="row">${sel("relType", r.type)}<button class="btn sm" data-ra="change" type="button">관계 바꾸기</button><button class="btn sm" data-ra="cut" type="button">끊기</button></div>`;
  return h;
}
function renderRequests() {
  const box = $("#relReq"); if (!box) return;
  const { S, esc } = D(), me = S.user?.uid;
  const inbox = me ? G.rels.filter((r) => r.pending && r.pending.from !== me && r.users.includes(me)) : [];
  box.hidden = !inbox.length;
  const rc = $("#reqCount"); if (rc) rc.textContent = inbox.length ? `· 요청 ${inbox.length}` : "";
  box.innerHTML = `<h3>받은 요청 ${inbox.length}</h3><ul class="users">${inbox.map((r) => {
    const other = r.users.find((u) => u !== me), nick = S.profiles?.[other]?.nick || "생존자";
    return `<li><b>${esc(nick)}</b><span class="note">'${esc(r.pending.type)}'${r.type ? ` (지금: ${esc(r.type)})` : ""}</span><span class="sp"></span><button class="btn sm" data-acc="${esc(other)}">수락</button><button class="btn sm" data-dec="${esc(other)}">거절</button><button class="btn sm" data-see="${esc(other)}">보기</button></li>`;
  }).join("")}</ul>`;
  box.querySelectorAll("[data-acc]").forEach((b) => b.onclick = () => relAct("accept", b.dataset.acc));
  box.querySelectorAll("[data-dec]").forEach((b) => b.onclick = () => relAct("decline", b.dataset.dec));
  box.querySelectorAll("[data-see]").forEach((b) => b.onclick = () => { G.sel = G.hub = b.dataset.see; setTab("map"); draw(); panel(); });
}

/* ───── 주소록 ───── */
function setTab(t) {
  G.tab = t;
  document.querySelectorAll(".sq").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sq === t)));
  $("#sq-map").hidden = t !== "map"; $("#sq-posts").hidden = t !== "posts"; $("#sq-book").hidden = t !== "book";
  if (t === "map") setTimeout(draw, 30); else renderBook();
}
function renderBook() {
  const list = $("#bookList"); if (!list) return;
  const { S, esc } = D(), me = S.user?.uid, det = $("#bookDetail");
  if (!me) { list.innerHTML = `<p class="emp">구글로 등록하면 주소록을 쓸 수 있습니다.</p>`; $("#bookFind").innerHTML = ""; det.innerHTML = ""; $("#bookN").textContent = ""; return; }
  const sel = (id, cur) => `<select data-rt="${esc(id)}" aria-label="관계" style="background:#111214;border:1px solid var(--ln);padding:6px;font-size:15px">${TYPES.map((t) => `<option${t === cur ? " selected" : ""}>${t}</option>`).join("")}</select>`;
  const mine = G.rels.filter((r) => r.users.includes(me)), nick = (u) => S.profiles?.[u]?.nick || "생존자";
  const order = (r) => (r.type ? TYPES.indexOf(r.type) : 9);
  const rows = [{ u: me, right: "나" }, ...mine.slice().sort((a, b) => order(a) - order(b) || nick(a.users.find((u) => u !== me)).localeCompare(nick(b.users.find((u) => u !== me)))).map((r) => {
    const o = r.users.find((u) => u !== me);
    const right = r.type ? r.type : r.pending?.from === me ? "요청 보냄" : "요청 받음";
    return { u: o, right: r.pending && r.pending.from !== me ? `${right} ·` + " 응답 필요" : right };
  })];
  if (!rows.find((x) => x.u === G.bsel)) G.bsel = rows[1]?.u || me;
  $("#bookN").textContent = `${rows.length}명`;
  list.innerHTML = rows.map((x) => `<div class="li${G.bsel === x.u ? " on" : ""}" role="listitem" tabindex="0" data-bu="${esc(x.u)}"><span class="l">${esc(nick(x.u))}</span><span class="r">${esc(x.right)}</span></div>`).join("");
  list.querySelectorAll("[data-bu]").forEach((r) => { const go = () => { G.bsel = r.dataset.bu; renderBook(); }; r.onclick = go; r.onkeydown = (ev) => { if (ev.key === "Enter") go(); }; });
  // 오른쪽: 고른 생존자
  const o = G.bsel, p = S.profiles?.[o] || {}, c = (S.chronicle?.crew || []).find((x) => x.uid === o);
  const line = p.bio || c?.role || [p.role, p.prevJob].filter(Boolean).join(" · ");
  const rowsDl = FIELDS.filter(([k]) => p[k] && k !== "bio").map(([k, t]) => `<dt>${t}</dt><dd>${esc(p[k])}</dd>`).join("");
  det.innerHTML = `<p class="eb3">SURVIVOR</p><h2>${esc(nick(o))}</h2>${line ? `<p>${esc(line)}</p>` : `<p class="note">아직 적은 소개가 없습니다.</p>`}
    ${rowsDl ? `<dl class="profile">${p.showReal && p.real ? `<dt>본명</dt><dd>${esc(p.real)}</dd>` : ""}${rowsDl}</dl>` : ""}
    <div class="relbox" id="relBox">${relControls(o)}</div>
    <div class="row"><button class="lnk" id="bookSee" type="button">생존자 지도에서 보기</button></div>`;
  det.querySelectorAll("[data-ra]").forEach((b) => b.onclick = async () => {
    if (b.dataset.ra === "cut" && b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "정말 끊기?"; return; }
    await relAct(b.dataset.ra, o, $("#relType")?.value);
  });
  const em = $("#editMe"); if (em) em.onclick = () => D().openReg(false);
  $("#bookSee").onclick = () => { G.sel = G.hub = o; setTab("map"); panel(); };
  $("#bookRel").hidden = o === me;
  $("#bookNote").hidden = o === me;
  // 찾기
  const q = G.bq.trim().toLowerCase(), linked = new Set(mine.flatMap((r) => r.users));
  const hits = q ? Object.entries(S.profiles || {}).filter(([u, p]) => u !== me && !linked.has(u) && p.nick && (p.nick.toLowerCase().includes(q) || (p.showReal && (p.real || "").toLowerCase().includes(q)))).slice(0, 10) : [];
  $("#bookFind").innerHTML = q ? (hits.map(([u, p]) => `<li><b>${esc(p.nick)}</b><span class="note">${esc([p.showReal && p.real, p.role].filter(Boolean).join(" · "))}</span><span class="sp"></span>${sel(u, "친구")}<button class="btn sm" data-b="add" data-u="${esc(u)}">잇기</button></li>`).join("") || `<li class="note">찾는 생존자가 없거나 이미 이어져 있습니다.</li>`) : "";
  $("#bookFind").querySelectorAll("[data-b]").forEach((b) => b.onclick = () => relAct(b.dataset.b, b.dataset.u, $("#bookFind").querySelector(`[data-rt="${b.dataset.u}"]`)?.value));
}

/* ───── 생존자 찾기 ───── */
function renderSearch() {
  const box = $("#pfResults"); if (!box) return;
  const { S, esc } = D(), q = G.q.trim().toLowerCase();
  if (!q) { box.innerHTML = ""; return; }
  const hits = Object.entries(S.profiles || {}).filter(([, p]) => p.nick && (p.nick.toLowerCase().includes(q) || (p.showReal && (p.real || "").toLowerCase().includes(q)))).slice(0, 12);
  box.innerHTML = hits.length ? hits.map(([uid, p]) => `<button class="chip" data-pf="${esc(uid)}" type="button">${esc(p.nick)}${p.showReal && p.real ? ` <span class="note">${esc(p.real)}</span>` : ""}</button>`).join("") : `<span class="note">찾는 생존자가 없습니다.</span>`;
  box.querySelectorAll("[data-pf]").forEach((b) => b.onclick = () => { G.sel = G.hub = b.dataset.pf; draw(); panel(); $("#profile").scrollIntoView({ behavior: "smooth", block: "nearest" }); });
}

/* ───── 프로필 칸 ───── */
export function panel() {
  const box = $("#profile"); if (!box) return;
  const { S, esc } = D(), P = people(), id = G.sel || hubId(P), p = P.get(id), me = S.user?.uid;
  if (!p) { box.innerHTML = `<p class="eb3">SURVIVOR</p><h2>생존자 지도</h2><p>구글로 등록하면 내가 가운데에 옵니다.</p>`; return; }
  const pr = p.prof || {}, c = p.crew;
  const back = me && id !== me && P.has(me) ? `<div class="row"><button class="lnk" id="toMe" type="button">나를 가운데로</button></div>` : "";
  const line = pr.bio || c?.role || "";
  const rows = FIELDS.filter(([k]) => pr[k] && k !== "bio").map(([k, t]) => `<dt>${t}</dt><dd>${esc(pr[k])}</dd>`).join("");
  box.innerHTML = `<p class="eb3">SURVIVOR${c?.core ? " · 창립" : ""}${id === me ? " · 나" : ""}</p><h2>${esc(p.label)}</h2>${line ? `<p>${esc(line)}</p>` : ""}
    <dl class="profile">${pr.showReal && pr.real ? `<dt>본명</dt><dd>${esc(pr.real)}</dd>` : ""}${rows}
    ${c ? `${c.role && c.role !== line ? `<dt>세계관 속 역할</dt><dd>${esc(c.role)}</dd>` : ""}${c.story ? `<dt>서사</dt><dd>${esc(c.story)}</dd>` : ""}${c.traits?.length ? `<dt>특징</dt><dd>${c.traits.map(esc).join(" · ")}</dd>` : ""}` : ""}</dl>
    ${p.uid ? `<div class="relbox" id="pfRelBox">${relControls(p.uid)}</div>` : ""}${back}
    ${S.admin && c ? `<details class="edit" style="margin-top:14px"><summary class="lnk">세계관 서사 고치기</summary>
      <label for="cRole">세계관 속 역할</label><input id="cRole" value="${esc(c.role || "")}">
      <label for="cStory">서사</label><textarea id="cStory">${esc(c.story || "")}</textarea>
      <label for="cTraits">특징 (쉼표로 구분)</label><input id="cTraits" value="${esc((c.traits || []).join(", "))}">
      <div class="row"><button class="btn sm" id="cSave" type="button">저장</button></div></details>` : ""}`;
  G.pfSel = p.uid || null;
  $("#pfRel").hidden = $("#pfNote").hidden = !p.uid || p.uid === me;
  const tm = $("#toMe"); if (tm) tm.onclick = () => { G.hub = G.sel = me; draw(); panel(); };
  const em = $("#editMe"); if (em) em.onclick = () => D().openReg(false);
  box.querySelectorAll("[data-ra]").forEach((b) => b.onclick = () => relAct(b.dataset.ra, p.uid, $("#relType")?.value));
  const cs = $("#cSave");
  if (cs) cs.onclick = async () => {
    c.role = $("#cRole").value.trim(); c.story = $("#cStory").value.trim(); c.traits = $("#cTraits").value.split(",").map((x) => x.trim()).filter(Boolean);
    try { await S.fb.setDoc(S.fb.doc(S.fb.db, "chronicle", "main"), S.chronicle); D().toast("서사를 저장했습니다."); } catch (e) { D().toast("저장 실패: " + e.code); }
  };
}

/* ───── 시작·정지 ───── */
export function start() {
  const { S } = D(), { db, collection, onSnapshot } = S.fb;
  stop();
  G.unsub = onSnapshot(collection(db, "relations"), (q) => { G.rels = q.docs.map((d) => ({ id: d.id, ...d.data() })); draw(); panel(); }, () => {});
}
export function stop() { G.unsub?.(); G.unsub = null; G.rels = []; G.hub = null; G.sel = null; }
export function wire() {
  $("#pfSearch").addEventListener("input", (e) => { G.q = e.target.value; renderSearch(); });
  $("#bookSearch").addEventListener("input", (e) => { G.bq = e.target.value; renderBook(); });
  $("#pfRel").addEventListener("click", () => { const t = $("#relType") || $("#pfRelBox button"); $("#pfRelBox")?.scrollIntoView({ behavior: "smooth", block: "center" }); t?.focus(); });
  $("#pfNote").addEventListener("click", () => {
    const n = D().S.profiles?.[G.pfSel]?.nick || ""; setTab("posts");
    const t = $("#postText"); if (t) { if (!t.value.startsWith("@" + n)) t.value = `@${n} ` + t.value; t.focus(); }
  });
  $("#bookRel").addEventListener("click", () => { const t = $("#relType") || $("#relBox button"); $("#relBox")?.scrollIntoView({ behavior: "smooth", block: "center" }); t?.focus(); });
  $("#bookNote").addEventListener("click", () => {
    const n = D().S.profiles?.[G.bsel]?.nick || ""; setTab("posts");
    const t = $("#postText"); if (t) { if (!t.value.startsWith("@" + n)) t.value = `@${n} ` + t.value; t.focus(); }
  });
  document.querySelectorAll(".sq").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.sq)));
  new ResizeObserver(() => draw()).observe($("#mapFig"));
}
