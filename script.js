(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const cfg = window.SITE_CONFIG || {};
  const wishes = [];   // {id,name,ct(ciphertext),...}; plaintext only exists after midnight (or for your own wish, on your phone)
  const params = new URLSearchParams(location.search);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- time target (IST midnight) ----------
     Owner test helpers:  ?preview=1  -> already unlocked
                          ?test=15    -> unlocks 15 seconds after page load */
  let target = new Date(cfg.unlockAtISO || "2027-01-01T00:00:00+05:30").getTime();
  if (params.get("test")) target = Date.now() + Number(params.get("test")) * 1000;
  if (params.get("preview")) target = 0;

  let unlocked = false;

  /* ---------- sky canvas: twinkling stars ---------- */
  const sky = $("sky"), sctx = sky.getContext("2d");
  let stars = [], shooting = null, W = 0, H = 0, dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    for (const c of [sky, fx]) { c.width = W * dpr; c.height = H * dpr; }
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round((W * H) / (W < 700 ? 5500 : 6500));
    stars = Array.from({ length: n }, () => ({
      x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.3 + .3,
      p: Math.random() * 6.28, s: Math.random() * 1.6 + .4,
    }));
  }
  const fx = $("fx"), fctx = fx.getContext("2d");
  resize();
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { resize(); layoutGarden(); }, 150); });

  function drawSky(t) {
    sctx.clearRect(0, 0, W, H);
    for (const s of stars) {
      const a = reduceMotion ? .7 : .35 + .65 * Math.abs(Math.sin(t / 1000 * s.s + s.p));
      sctx.globalAlpha = a;
      sctx.fillStyle = "#fff6dc";
      sctx.beginPath(); sctx.arc(s.x, s.y, s.r, 0, 6.28); sctx.fill();
    }
    sctx.globalAlpha = 1;
    if (!reduceMotion) {
      if (!shooting && Math.random() < .004) shooting = { x: Math.random() * W * .8, y: Math.random() * H * .3, l: 0 };
      if (shooting) {
        shooting.l += 14;
        const g = sctx.createLinearGradient(shooting.x, shooting.y, shooting.x - shooting.l * .9, shooting.y - shooting.l * .45);
        g.addColorStop(0, "rgba(255,240,200,.9)"); g.addColorStop(1, "transparent");
        sctx.strokeStyle = g; sctx.lineWidth = 2; sctx.beginPath();
        sctx.moveTo(shooting.x, shooting.y);
        sctx.lineTo(shooting.x - shooting.l * .9, shooting.y - shooting.l * .45); sctx.stroke();
        shooting.x += 12; shooting.y += 6;
        if (shooting.l > 120 || shooting.x > W) shooting = null;
      }
    }
  }

  /* ---------- drifting background lanterns ---------- */
  (function bgLanterns() {
    const box = $("bgLanterns"), n = innerWidth < 700 ? 14 : 26;
    for (let i = 0; i < n; i++) {
      const d = document.createElement("div"); d.className = "bg-lantern";
      const far = Math.random();
      d.style.cssText = `left:${Math.random() * 100}%;--s:${8 + far * 22}px;--o:${.25 + far * .4};--b:${(1 - far) * 2}px;` +
        `--d:${40 - far * 18}s;--delay:${-Math.random() * 40}s;--sway:${(Math.random() - .5) * 120}px;--top:${Math.random() * 90}%`;
      box.appendChild(d);
    }
  })();

  /* ---------- lantern garden ---------- */
  const garden = $("garden");
  const rnd = (a, b) => a + Math.random() * (b - a);
  function layoutGarden() {
    const cols = innerWidth < 520 ? 2 : innerWidth < 900 ? 3 : 4;
    const rows = Math.ceil(wishes.length / cols);
    const cellH = innerWidth < 520 ? 230 : 270;
    garden.style.height = rows * cellH + 80 + "px";
    garden.querySelectorAll(".lantern").forEach((el) => {
      const i = +el.dataset.i, r = Math.floor(i / cols), c = i % cols;
      const rowCount = Math.min(cols, wishes.length - r * cols);
      const offset = (cols - rowCount) / 2;            // centre a short last row
      const jx = +el.dataset.jx, jy = +el.dataset.jy;
      el.style.left = ((c + offset + .5 + jx * .22) / cols) * 100 + "%";
      el.style.top = r * cellH + 30 + jy * 36 + (c % 2 ? 22 : 0) + "px";
    });
  }
  function addLantern(w, i, isNew) {
    const b = document.createElement("button");
    b.className = "lantern" + (isNew ? " born" : ""); b.type = "button"; b.dataset.i = i;
    b.dataset.jx = rnd(-1, 1); b.dataset.jy = rnd(-1, 1);
    const size = innerWidth < 520 ? rnd(82, 104) : rnd(96, 124);
    b.style.cssText = `--w:${size}px;--fd:${rnd(5, 9)}s;--fdelay:${-rnd(0, 8)}s;--fx:${rnd(8, 22)}px;--fy:${rnd(14, 34)}px`;
    b.setAttribute("aria-label", `Lantern ${i + 1}, ${w.name}` + (unlocked ? ", unlocked" : ", locked"));
    b.innerHTML = `<span class="l-glow"></span><span class="l-body"><span class="l-emoji">${w.emoji ? escapeHTML(w.emoji) : "✨"}</span></span>` +
      `<span class="l-tassel"></span><span class="l-label"><span class="l-num">${i + 1}.</span>${escapeHTML(w.name)}</span>`;
    b.addEventListener("click", () => onLantern(b, w));
    garden.appendChild(b); elById.set(w.id, b);
    return b;
  }
  function refreshEmpty() { $("empty").hidden = wishes.length > 0; }
  function buildGarden() {
    wishes.forEach((w, i) => addLantern(w, i, false));
    layoutGarden(); refreshEmpty();
  }

  /* ==========================================================================
     Storage + sync.   Flow:  type wish -> save plaintext in THIS phone's localStorage
       -> encrypt in the browser (time-lock to midnight IST) -> send ciphertext only
       -> Google Sheet.  Plaintext never leaves the phone before midnight.
     ========================================================================== */
  const LS_MINE = "sky-mine-2027", LS_CACHE = "sky-cache-2027", LS_LOCAL = "sky-local-server-2027";
  const sheetUrl = cfg.sheetUrl || "", useCloud = !!sheetUrl;
  const cfgTarget = new Date(cfg.unlockAtISO || "2027-01-01T00:00:00+05:30").getTime();
  const testMode = !!(params.get("test") || params.get("preview"));
  let clockOffset = 0, synced = false, serverRound = 0;
  const wishRound = () => serverRound || SkyLock.roundFor(cfgTarget);
  const nowMs = () => Date.now() + clockOffset;          // server-corrected clock (a wrong phone clock cannot unlock early)

  const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch { return []; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const getMine = () => { try { return JSON.parse(localStorage.getItem(LS_MINE) || "null"); } catch { return null; } };
  const setMine = (m) => lsSet(LS_MINE, m);
  const hex = (u8) => [...u8].map((x) => x.toString(16).padStart(2, "0")).join("");
  const rand = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
  const sha256hex = async (str) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str))));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function http(url, opt) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000);
    try { const r = await fetch(url, { ...opt, signal: ac.signal }); return await r.json(); } finally { clearTimeout(t); }
  }
  // POST body is a plain string (text/plain) so no CORS preflight is needed (Apps Script cannot answer one)
  const cloudList = () => http(sheetUrl + (sheetUrl.includes("?") ? "&" : "?") + "_=" + Date.now());
  const cloudSend = (d) => http(sheetUrl, { method: "POST", body: JSON.stringify(d) });
  // Local-only demo "server" (used when sheetUrl is empty): same rules, no real time enforcement.
  const localList = async () => ({ now: Date.now(), unlockMs: cfgTarget, round: SkyLock.roundFor(cfgTarget), wishes: lsGet(LS_LOCAL).map(({ th, ...w }) => w) });
  const localSend = async (d) => {
    const l = lsGet(LS_LOCAL), i = l.findIndex((x) => x.id === d.id);
    if (d.action === "create") { if (i !== -1) return { ok: false, error: "duplicate" }; l.push({ id: d.id, name: d.name, ct: d.ct, th: d.th, t: Date.now() }); }
    else { if (i === -1 || l[i].th !== await sha256hex(d.token)) return { ok: false, error: "denied" }; l[i].name = d.name; l[i].ct = d.ct; }
    lsSet(LS_LOCAL, l); return { ok: true };
  };
  const send = useCloud ? cloudSend : localSend;

  /* ---- lanterns <-> wishes ---- */
  const byId = new Map(), elById = new Map();
  function updateLabel(w) {
    const el = elById.get(w.id); if (!el) return;
    el.querySelector(".l-label").lastChild.textContent = w.name;
    el.setAttribute("aria-label", `Lantern ${wishes.indexOf(w) + 1}, ${w.name}${w.mine ? ", your wish" : ""}`);
  }
  function setLanternEmoji(w) { const el = elById.get(w.id); if (el) el.querySelector(".l-emoji").textContent = w.emoji || "✨"; }
  function adoptMine(w) {
    const m = getMine(); if (!m || m.id !== w.id) return;
    w.mine = true; w.local = { wish: m.wish, emoji: m.emoji }; w.name = m.name;
    elById.get(w.id)?.classList.add("mine"); updateLabel(w);
  }
  function ensureMineLantern(isNew) {           // own lantern shows immediately, even before the server has it
    const m = getMine(); if (!m) return null;
    let w = byId.get(m.id);
    if (!w) {
      w = { id: m.id, name: m.name, ct: m.ct, t: m.t, wish: "", emoji: "" };
      byId.set(w.id, w); wishes.push(w); addLantern(w, wishes.length - 1, !!isNew); layoutGarden(); refreshEmpty();
    }
    adoptMine(w); return elById.get(m.id);
  }
  function ingest(list) {                       // list = [{id,name,ct,t}] from the server (ciphertext only)
    let added = false;
    list = list.slice().sort((x, y) => (x.t || 0) - (y.t || 0));
    for (const s of list) {
      if (!s || !s.id) continue;
      let w = byId.get(s.id);
      if (w) {
        if (s.ct && s.ct !== w.ct) { w.ct = s.ct; if (!w.mine) { w.wish = ""; w.bad = false; } }
        if (s.name && s.name !== w.name && !w.mine) { w.name = s.name; updateLabel(w); }
        continue;
      }
      w = { id: s.id, name: String(s.name || "Friend"), ct: s.ct, t: s.t || 0, wish: "", emoji: "" };
      byId.set(w.id, w); wishes.push(w); addLantern(w, wishes.length - 1, false); adoptMine(w); added = true;
    }
    if (added) { layoutGarden(); refreshEmpty(); }
  }
  async function refresh() {
    try {
      const j = await (useCloud ? cloudList() : localList());
      if (!j || !Array.isArray(j.wishes)) throw new Error("bad list");
      clockOffset = useCloud ? (Number(j.now) || Date.now()) - Date.now() : 0;
      serverRound = Number(j.round) || 0;
      if (!testMode && j.unlockMs) target = Number(j.unlockMs);        // the server's timestamp is the authority
      synced = true; lsSet(LS_CACHE, j.wishes); ingest(j.wishes); return true;
    } catch (e) { console.warn("Could not reach the wish server", e); return false; }
  }

  /* ---- my own wish: save locally, encrypt, sync with automatic retry ---- */
  let syncing = false;
  async function syncMine(wait) {
    if (syncing && wait) { for (let i = 0; i < 80 && syncing; i++) await sleep(250); }
    let m = getMine(); if (!m || !m.dirty) return "ok";
    if (syncing) return "offline";
    syncing = true;
    try {
      if (serverRound && m.round !== serverRound) {            // server uses a different unlock round: re-seal from the local plaintext
        m.ct = await SkyLock.encrypt({ w: m.wish, e: m.emoji }, serverRound); m.round = serverRound; m.ver = (m.ver || 0) + 1; setMine(m);
      }
      const sentVer = m.ver, base = { id: m.id, name: m.name, ct: m.ct };
      let res;
      try {
        if (m.created) res = await send({ action: "edit", ...base, token: m.token });
        else {
          res = await send({ action: "create", ...base, th: await sha256hex(m.token) });
          if (res && res.error === "duplicate") res = await send({ action: "edit", ...base, token: m.token });   // an earlier attempt landed but its reply was lost
        }
      } catch (e) { return "offline"; }
      const cur = getMine() || m;
      if (res && res.ok) { cur.created = true; if (cur.ver === sentVer) cur.dirty = false; setMine(cur); refresh(); return "ok"; }
      const code = (res && res.error) || "";
      if (code === "closed") { cur.dirty = false; cur.closed = true; setMine(cur); return "closed"; }
      if (["bad_request", "denied", "full", "too_many_edits", "duplicate"].includes(code)) { cur.dirty = false; cur.rejected = code; setMine(cur); return "rejected"; }
      return "offline";                                         // unknown reply (e.g. Google error page): keep and retry
    } finally { syncing = false; renderMine(); }
  }
  function discardMine() {
    const m = getMine(); if (!m) return;
    localStorage.removeItem(LS_MINE);
    const w = byId.get(m.id), i = wishes.indexOf(w);
    if (w) { byId.delete(m.id); wishes.splice(i, 1); elById.get(m.id)?.remove(); elById.delete(m.id); garden.querySelectorAll(".lantern").forEach((el, k) => { el.dataset.i = k; }); layoutGarden(); refreshEmpty(); }
    renderMine();
  }
  function renderMine() {
    const m = getMine(), btn = $("writeBtn"), st = $("myStatus");
    btn.textContent = m ? "✏️ Edit my wish" : "🏮 Write a wish";
    btn.hidden = unlocked; st.hidden = unlocked || !m;
    if (!m) return;
    st.className = "my-status" + (m.dirty ? " pending" : "");
    st.textContent = m.closed ? "Midnight passed before your last change could be sent."
      : m.rejected ? "The server did not accept your last change."
      : m.dirty ? "⏳ Not sent yet. It is safe on this phone and will be sent automatically when you are online."
      : "🔒 Your wish is sealed and saved. You can edit it until midnight.";
  }

  /* ---- decrypting after midnight (needs the drand beacon, which does not exist before) ---- */
  function decryptOne(w) {
    if (w.wish || w.bad) return Promise.resolve(true);
    if (w._p) return w._p;
    w._p = (async () => {
      try {
        await SkyLock.ready(wishRound());                    // throws if the key is not published yet / network down
      } catch (e) { return false; }
      try {
        const p = await SkyLock.decrypt(w.ct);
        w.wish = String(p.w || "").slice(0, 1000); w.emoji = String(p.e || "").slice(0, 8); setLanternEmoji(w); return true;
      } catch (e) {
        if (/too early/i.test(String(e && e.message))) return false;   // this phone's clock is a few seconds behind
        w.bad = true; w.wish = "(this wish could not be opened)"; return true;   // modified / invalid ciphertext: never expose data
      } finally { w._p = null; }
    })();
    return w._p;
  }
  let decRunning = false;
  async function decryptAllLoop() {
    if (decRunning) return; decRunning = true;
    try {
      for (let pass = 0; pass < 400; pass++) {
        await refresh();
        const todo = wishes.filter((w) => w.ct && !w.wish && !w.bad);
        if (!todo.length) break;
        let ok = true;
        for (const w of todo) { if (!(await decryptOne(w))) { ok = false; break; } await sleep(0); }
        if (ok) break;
        await sleep(3000);
      }
    } finally { decRunning = false; }
  }

  async function loadStored() {
    ingest(lsGet(LS_CACHE)); ensureMineLantern(false); renderMine();
    await refresh(); ensureMineLantern(false); renderMine(); syncMine();
    setInterval(() => { if (!document.hidden) refresh(); }, 30000);
    setInterval(() => { if (getMine()?.dirty) syncMine(); }, 10000);          // automatic retry
    addEventListener("online", () => { syncMine(); refresh(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden && getMine()?.dirty) syncMine(); });
  }

  /* ---------- wish form (write / edit own wish) ---------- */
  const formModal = $("formModal"), form = $("wishForm");
  function openForm() {
    if (unlocked) return;
    lastFocus = document.activeElement; formModal.hidden = false; $("fErr").textContent = "";
    const m = getMine();
    $("formTitle").textContent = m ? "Edit your wish" : "Send a wish";
    $("fSubmit").textContent = m ? "Update lantern" : "Release lantern";
    $("fName").value = m ? m.name : ""; $("fEmoji").value = m ? m.emoji : ""; $("fWish").value = m ? m.wish : "";
    $("fName").focus();
  }
  function closeForm() { if (formModal.hidden) return; formModal.hidden = true; lastFocus?.focus?.(); }
  $("writeBtn").addEventListener("click", openForm);
  formModal.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeForm(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") closeForm(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = (t) => { $("fErr").textContent = t; };
    const name = $("fName").value.trim().slice(0, cfg.maxNameLength || 30), emoji = $("fEmoji").value.trim().slice(0, 8),
      wish = $("fWish").value.trim().slice(0, cfg.maxWishLength || 500);
    if (!name || !wish) return err("Please add your name and a wish.");
    if (unlocked) return err("Midnight has passed. Wishes can no longer be changed.");
    if (!window.SkyLock) return err("The encryption file did not load. The 'vendor/skylock.js' file is missing on the website. Upload the whole 'vendor' folder.");
    if (!window.crypto || !crypto.subtle) return err("This page is not in a secure context (" + location.protocol + "//" + location.host + "). Open it with an https:// link (your GitHub Pages link) or http://localhost.");
    const btn = $("fSubmit"), label = btn.textContent; btn.disabled = true; btn.textContent = "Sealing...";
    try {
      const isNew = !getMine();
      const m = getMine() || { id: rand(16), token: rand(32), created: false, ver: 0, t: Date.now() };
      const round = wishRound();
      const ct = await SkyLock.encrypt({ w: wish, e: emoji }, round);          // encrypt on this device (works offline)
      Object.assign(m, { name, emoji, wish, ct, round, dirty: true, closed: false, rejected: "", ver: (m.ver || 0) + 1 });
      setMine(m);                                                               // plaintext + edit token stay in THIS browser only
      const el = ensureMineLantern(isNew); renderMine();
      btn.textContent = "Sending...";
      const res = await syncMine(true);
      if (res === "ok") {
        closeForm(); el?.scrollIntoView({ behavior: "smooth", block: "center" });
        showToast("Your wish is sealed and saved. You can edit it until midnight.");
      } else if (res === "offline") {
        closeForm(); showToast("No connection yet. Your wish is safe on this phone and will be sent automatically.");
      } else if (res === "closed") {
        closeForm(); showToast("Midnight has passed. Wishes can no longer be changed.");
      } else {
        if (!m.created) discardMine();
        err("The server did not accept this wish. Please try again.");
      }
    } catch (x) { console.error(x); err("Could not seal your wish on this device. Please try again."); }
    finally { btn.disabled = false; btn.textContent = label; }
  });

  function escapeHTML(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  /* ---------- toast ---------- */
  const toast = $("toast"); let tt;
  function showToast(msg) {
    toast.textContent = msg; toast.classList.add("show");
    clearTimeout(tt); tt = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  /* ---------- modal ---------- */
  const modal = $("modal"), letter = modal.querySelector(".letter");
  let lastFocus = null, openLantern = null;
  function onLantern(el, w) {
    if (!unlocked) {
      if (w.mine && w.local) { openLetter({ name: w.name, wish: w.local.wish, emoji: w.local.emoji }, el, true); return; }   // your own wish
      showToast("The wishes are waiting for midnight.");
      if (!reduceMotion) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); setTimeout(() => el.classList.remove("shake"), 520); }
      return;
    }
    openUnlocked(el, w);
  }
  async function openUnlocked(el, w) {
    if (!w.wish) {
      showToast("Opening the lantern...");
      const ok = await decryptOne(w);
      if (!ok && w.local) { w.wish = w.local.wish; w.emoji = w.local.emoji; }                 // your own wish, if the sky is unreachable
      else if (!ok) { showToast("The sky is not answering yet. Try again in a moment."); decryptAllLoop(); return; }
    }
    el.classList.add("lit", "opened");
    const r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height * .4, 26, ["#ffd98a", "#ffb347", "#fff2c4"], 3);
    chime(659.25, .12);
    setTimeout(() => openLetter(w, el, false), reduceMotion ? 0 : 450);
  }
  function openLetter(w, el, own) {
    lastFocus = document.activeElement; openLantern = el;
    $("letterTo").textContent = own ? "Your sealed wish" : "A wish from";
    $("letterEdit").hidden = !own;
    $("letterName").textContent = w.name;
    $("letterBody").textContent = w.wish;
    $("letterEmoji").textContent = w.emoji || "";
    $("letterFrom").textContent = own ? "Only you can read this until midnight." : "";
    const ph = $("letterPhoto");
    ph.hidden = true;
    modal.hidden = false; document.body.classList.add("modal-open");
    letter.scrollTop = 0; letter.focus();
  }
  function closeLetter() {
    if (modal.hidden) return;
    modal.hidden = true; document.body.classList.remove("modal-open");
    if (openLantern) openLantern.classList.remove("lit");
    (lastFocus || document.body).focus?.();
  }
  modal.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeLetter(); });
  $("letterEdit").addEventListener("click", () => { closeLetter(); openForm(); });
  addEventListener("keydown", (e) => {
    if (modal.hidden) return;
    if (e.key === "Escape") closeLetter();
    if (e.key === "Tab") { // focus trap
      const f = [...modal.querySelectorAll("button")];
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === letter)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* ---------- countdown ---------- */
  const pad = (n) => String(n).padStart(2, "0");
  const cd = { d: $("cd-d"), h: $("cd-h"), m: $("cd-m"), s: $("cd-s") };
  let lastSec = -1;
  function tick() {
    const ms = target - nowMs();
    if (ms <= 0) {
      if (unlocked) return;
      if (testMode || synced) unlock(lastSec !== -1);          // never unlock from the phone's own clock alone
      else $("istNote").textContent = "Checking the sky...";
      return;
    }
    const sec = Math.ceil(ms / 1000);
    if (sec === lastSec) return; lastSec = sec;
    cd.d.textContent = pad(Math.floor(sec / 86400));
    cd.h.textContent = pad(Math.floor(sec % 86400 / 3600));
    cd.m.textContent = pad(Math.floor(sec % 3600 / 60));
    cd.s.textContent = pad(sec % 60);
  }

  /* ---------- unlock + celebration ---------- */
  function unlock(live) {
    unlocked = true;
    document.body.classList.remove("locked");
    document.body.classList.add("celebrating");
    $("title").innerHTML = "Happy New Year<br>2027!";
    $("year").hidden = true;
    $("subtitle").textContent = "A new year, a new beginning, a thousand beautiful possibilities.";
    $("countdown").hidden = true; $("istNote").hidden = true;
    $("gardenHint").textContent = "Tap a lantern to read its wish.";
    $("empty").textContent = "No wishes were sent this time.";
    $("celebrateBtn").hidden = false;
    garden.querySelectorAll(".lantern").forEach((l) => l.setAttribute("aria-label", l.getAttribute("aria-label") + ", unlocked"));
    $("flash").classList.add("go");
    startFireworks(live ? 14000 : 6000);
    ambient = true;
    if (live) { chime(523.25, .2); setTimeout(() => chime(783.99, .2), 250); setTimeout(() => chime(1046.5, .2), 500); }
    renderMine(); decryptAllLoop();
    announce("It is now New Year 2027. The lanterns are unlocked.");
  }
  function announce(msg) { showToast(msg); }
  $("celebrateBtn").addEventListener("click", () => { startFireworks(9000); chime(880, .18); });

  /* ---------- effects: fireworks, confetti, particles ---------- */
  let parts = [], fwUntil = 0, nextShell = 0, ambient = false, motes = [];
  const palette = [["#ffd98a", "#ffb347"], ["#ff9a9a", "#ffd0a0"], ["#9ad7ff", "#e6f6ff"], ["#d9a8ff", "#fff0ff"], ["#a8ffcf", "#f0fff6"], ["#ffe27a", "#ff8a3c"]];

  function burst(x, y, n, colors, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, v = Math.random() * speed + speed * .3;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: rnd(.012, .025), g: .035, r: rnd(1.2, 2.4), c: colors[i % colors.length] });
    }
  }
  function shell() {
    const x = rnd(W * .1, W * .9), y = rnd(H * .12, H * .5), p = palette[Math.floor(Math.random() * palette.length)];
    burst(x, y, innerWidth < 600 ? 55 : 90, p, rnd(3, 5.5));
    pop();
  }
  function confetti() {
    const cols = ["#ffd98a", "#ffb347", "#fff2c4", "#e0a43b", "#ff8a3c"];
    for (let i = 0; i < (innerWidth < 600 ? 70 : 130); i++) {
      parts.push({ x: rnd(0, W), y: rnd(-H * .3, -10), vx: rnd(-.8, .8), vy: rnd(1.2, 3), life: 1, decay: .0025, g: .01, r: rnd(2, 4.2), c: cols[i % cols.length], conf: true, rot: rnd(0, 6.28), vr: rnd(-.2, .2) });
    }
  }
  function startFireworks(ms) {
    if (reduceMotion) { confetti(); return; }
    fwUntil = performance.now() + ms; nextShell = 0; confetti();
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function initMotes() {
    motes = Array.from({ length: innerWidth < 700 ? 25 : 45 }, () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(.8, 2.2), vy: rnd(.15, .5), p: rnd(0, 6.28), s: rnd(.5, 1.5) }));
  }
  initMotes();

  function drawFx(t) {
    fctx.globalCompositeOperation = "destination-out";
    fctx.fillStyle = "rgba(0,0,0,.22)"; fctx.fillRect(0, 0, W, H);
    fctx.globalCompositeOperation = "lighter";
    if (t < fwUntil && t > nextShell) { shell(); nextShell = t + rnd(280, 800); }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.vy += p.g; p.x += p.vx; p.y += p.vy; p.life -= p.decay; p.vx *= p.conf ? 1 : .985;
      if (p.life <= 0 || p.y > H + 20) { parts.splice(i, 1); continue; }
      fctx.globalAlpha = Math.max(p.life, 0); fctx.fillStyle = p.c;
      if (p.conf) { p.rot += p.vr; p.x += Math.sin(p.rot) * .6; fctx.save(); fctx.translate(p.x, p.y); fctx.rotate(p.rot); fctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); fctx.restore(); }
      else { fctx.beginPath(); fctx.arc(p.x, p.y, p.r, 0, 6.28); fctx.fill(); }
    }
    if (ambient && !reduceMotion) {
      fctx.fillStyle = "#ffd98a";
      for (const m of motes) {
        m.y -= m.vy; m.x += Math.sin(t / 1200 * m.s + m.p) * .3;
        if (m.y < -5) { m.y = H + 5; m.x = rnd(0, W); }
        fctx.globalAlpha = .25 + .5 * Math.abs(Math.sin(t / 900 * m.s + m.p));
        fctx.beginPath(); fctx.arc(m.x, m.y, m.r, 0, 6.28); fctx.fill();
      }
    }
    fctx.globalAlpha = 1; fctx.globalCompositeOperation = "source-over";
  }

  let raf = 0;
  function loop(t) {
    drawSky(t); drawFx(t);
    raf = document.hidden ? 0 : requestAnimationFrame(loop);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !raf) raf = requestAnimationFrame(loop); });

  /* ---------- sound (synthesised, off until the visitor opts in) ---------- */
  const soundBtn = $("soundBtn"); let ac = null, soundOn = false, melody = 0;
  const scale = [392, 440, 523.25, 587.33, 659.25, 783.99, 880];
  function chime(freq, vol = .12) {
    if (!soundOn || !ac) return;
    const t = ac.currentTime;
    [1, 2.005, 3.01].forEach((m, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = "sine"; o.frequency.value = freq * m;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol / (i + 1), t + .02);
      g.gain.exponentialRampToValueAtTime(.0001, t + 2.4 / (i + 1));
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 2.6);
    });
  }
  function pop() {
    if (!soundOn || !ac) return;
    const t = ac.currentTime, len = ac.sampleRate * .25, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = "lowpass"; f.frequency.value = 900; g.gain.value = .12;
    s.buffer = buf; s.connect(f).connect(g).connect(ac.destination); s.start(t);
  }
  setInterval(() => { // gentle ambient melody while sound is on
    if (soundOn && !document.hidden) { melody = (melody + (Math.random() < .5 ? 1 : 2)) % scale.length; chime(scale[melody], .06); }
  }, 2600);
  soundBtn.addEventListener("click", () => {
    if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === "suspended") ac.resume();
    soundOn = !soundOn;
    soundBtn.setAttribute("aria-pressed", soundOn);
    soundBtn.setAttribute("aria-label", soundOn ? "Sound is on. Mute sound" : "Sound is off. Turn sound on");
    if (soundOn) chime(659.25, .15);
  });

  /* ---------- start ---------- */
  buildGarden(); loadStored();
  tick(); setInterval(tick, 250);
  raf = requestAnimationFrame(loop);
})();
