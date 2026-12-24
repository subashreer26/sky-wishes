// End-to-end: REAL website in REAL Chrome (phone + desktop) <-> REAL apps-script.gs (Google services faked) <-> LIVE drand.
// Unlock time is set ~2 minutes ahead so the automatic midnight unlock can be observed for real.
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const puppeteer = require("puppeteer-core");
const { load } = require("./gas-mock");
const ROOT = path.join(__dirname, "..");
const SHOTS = process.env.SHOTS || "/tmp";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  PASS", m); } else { fail++; console.log("  FAIL", m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (n) => crypto.randomBytes(n).toString("hex");
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

(async () => {
  const T = Math.ceil((Date.now() + 130000) / 1000) * 1000;                       // "midnight" = ~130 s from now
  const iso = new Date(T + 19800000).toISOString().slice(0, 19) + "+05:30";
  const G = load({ unlockISO: iso, nowMs: 0, liveClock: true });
  const ctl = { delay: 0, dropNext: false };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (url.pathname === "/exec") {
      let body = ""; for await (const c of req) body += c;
      if (ctl.delay) await sleep(ctl.delay);
      const out = req.method === "POST" ? G.api.doPost({ postData: { contents: body } }) : G.api.doGet();
      if (req.method === "POST" && ctl.dropNext) { ctl.dropNext = false; return req.socket.destroy(); }   // processed, but the reply is lost
      res.setHeader("Content-Type", "application/json"); return res.end(out.text);
    }
    if (url.pathname === "/__rows") return res.end(JSON.stringify(G.sheets.Wishes || []));
    if (url.pathname === "/__ctl") { Object.assign(ctl, JSON.parse(url.searchParams.get("v"))); return res.end("ok"); }
    if (url.pathname === "/__tamper") {
      const row = G.sheets.Wishes.find((r) => r[2] === url.searchParams.get("name")); const b = row[3].split("\n");
      b[3] = b[3].slice(0, 5) + (b[3][5] === "A" ? "B" : "A") + b[3].slice(6); row[3] = b.join("\n"); return res.end("ok");
    }
    if (url.pathname === "/messages.js") {
      res.setHeader("Content-Type", "text/javascript");
      return res.end(`window.SITE_CONFIG={unlockAtISO:"${iso}",maxNameLength:30,maxWishLength:500,sheetUrl:"http://127.0.0.1:${server.address().port}/exec"};`);
    }
    const f = path.join(ROOT, url.pathname === "/" ? "index.html" : url.pathname);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end("nf"); }
    res.setHeader("Content-Type", { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }[path.extname(f)] || "application/octet-stream");
    res.end(fs.readFileSync(f));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const PORT = server.address().port, SITE = `http://127.0.0.1:${PORT}/`, EXEC = `http://127.0.0.1:${PORT}/exec`;
  const rows = () => G.sheets.Wishes.slice(1);
  const rowOf = (name) => rows().find((r) => r[2] === name);

  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const phone = { viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" };
  async function open(kind, { skewDays = 0 } = {}) {
    const ctx = await browser.createBrowserContext(), page = await ctx.newPage();
    if (kind === "phone") { await page.setViewport(phone.viewport); await page.setUserAgent(phone.ua); } else await page.setViewport({ width: 1280, height: 800 });
    if (skewDays) await page.evaluateOnNewDocument((ms) => { const d = Date.now; Date.now = () => d() + ms; }, skewDays * 86400000);
    page.bodies = []; page.on("response", async (r) => { try { if (r.url().startsWith(SITE) || r.url().includes("drand")) page.bodies.push(await r.text()); } catch {} });
    page.on("pageerror", (e) => console.log("   [page error]", e.message));
    await page.goto(SITE, { waitUntil: "load" }); await page.waitForSelector("#garden");
    await sleep(800); return page;
  }
  const submit = async (page, name, wish, emoji = "") => {
    await page.evaluate(() => document.getElementById("writeBtn").click()); await page.waitForSelector("#wishForm", { visible: true });
    await page.$eval("#fName", (e) => (e.value = "")); await page.$eval("#fWish", (e) => (e.value = "")); await page.$eval("#fEmoji", (e) => (e.value = ""));
    await page.type("#fName", name); await page.type("#fWish", wish); if (emoji) await page.type("#fEmoji", emoji);
    await page.click("#fSubmit");
  };
  const toastHas = (page, re) => page.waitForFunction((s) => new RegExp(s, "i").test(document.getElementById("toast").textContent) && document.getElementById("toast").classList.contains("show"), { timeout: 20000 }, re.source).then(() => true, () => false);
  const mine = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("sky-mine-2027") || "null"));
  const lanternNames = (page) => page.$$eval(".lantern .l-label", (els) => els.map((e) => e.lastChild.textContent));
  const tap = (page, name) => page.evaluate((n) => { [...document.querySelectorAll(".lantern")].find((l) => l.querySelector(".l-label").lastChild.textContent === n).click(); }, name);
  const post = (obj) => fetch(EXEC, { method: "POST", body: JSON.stringify(obj) }).then((r) => r.json());
  const A_W = "Arun ORIGINAL secret wish", A_W2 = "Arun EDITED secret wish for everyone", K_W = "Kumar PRIVATE greeting", D_W = "Divya OFFLINE wish", E_W = "Esha LOSTREPLY wish";

  console.log("\n[Friend A · PHONE] submit");
  const A = await open("phone");
  ok(await A.evaluate(() => document.body.classList.contains("locked")), "page loads locked; countdown shown");
  ok(/sealed until New Year midnight/i.test(await A.$eval("#gardenHint", (e) => e.textContent)), "message: wishes are sealed until New Year midnight");
  ctl.delay = 1500;
  await submit(A, "Arun", A_W, "🌟"); await sleep(700);
  ok(!(/sealed and saved/i.test(await A.$eval("#toast", (e) => e.textContent))) && /Sending/.test(await A.$eval("#fSubmit", (e) => e.textContent)), "NO success message while the server has not confirmed yet");
  ok(await toastHas(A, /sealed and saved/), "success message appears only after the server confirms"); ctl.delay = 0;
  const m1 = await mine(A);
  ok(m1 && m1.wish === A_W && m1.name === "Arun" && m1.token.length === 64 && m1.dirty === false, "original wish + edit token saved in the phone's Local Storage; sync complete");
  ok(rows().length === 1 && rowOf("Arun")[3].startsWith("-----BEGIN AGE ENCRYPTED FILE-----"), "Sheet received exactly 1 encrypted record automatically");
  ok(!JSON.stringify(G.sheets).includes("ORIGINAL") && !JSON.stringify(G.sheets).includes(m1.token), "Sheet has no plaintext and no raw token");
  await A.screenshot({ path: `${SHOTS}/phone-locked-a.png` });

  console.log("\n[Friend A] refresh keeps edit ability, then edit");
  await A.reload({ waitUntil: "load" }); await sleep(1200);
  ok(/Edit my wish/.test(await A.$eval("#writeBtn", (e) => e.textContent)) && /sealed and saved/.test(await A.$eval("#myStatus", (e) => e.textContent)), "after refresh: 'Edit my wish' still available, status shows sealed");
  const ctBefore = rowOf("Arun")[3];
  await A.evaluate(() => document.getElementById("writeBtn").click()); await A.waitForSelector("#wishForm", { visible: true });
  ok((await A.$eval("#fWish", (e) => e.value)) === A_W, "edit form is pre-filled with the friend's own original wish");
  await A.$eval("#fWish", (e) => (e.value = "")); await A.type("#fWish", A_W2); await A.click("#fSubmit");
  ok(await toastHas(A, /sealed and saved/), "edit confirmed by server");
  ok(rowOf("Arun")[3] !== ctBefore && rowOf("Arun")[6] === 1 && rows().length === 1, "server's ENCRYPTED record updated (edit count 1), still 1 row");
  ok((await mine(A)).wish === A_W2, "Local Storage updated with the edited wish");

  console.log("\n[Friend B · DESKTOP] submit, cannot see or edit A's wish");
  const B = await open("desktop");
  ok((await lanternNames(B)).includes("Arun"), "B sees A's lantern (name only)");
  await submit(B, "Kumar", K_W); await toastHas(B, /sealed and saved/);
  ok(rows().length === 2, "2 records");
  await tap(B, "Arun"); await sleep(400);
  ok(/waiting for midnight/i.test(await B.$eval("#toast", (e) => e.textContent)) && (await B.$eval("#modal", (e) => e.hidden)), "tapping A's lantern before midnight shows no wish");
  const html = await B.content();
  ok(![A_W, A_W2, "ORIGINAL", "EDITED"].some((t) => html.includes(t) || B.bodies.some((b) => b.includes(t))), "B's page + all network traffic contain none of A's wish text");
  const aId = m1.id, bTok = (await mine(B)).token;
  ok((await post({ action: "edit", id: aId, name: "Arun", ct: rowOf("Arun")[3], token: bTok })).error === "denied", "Friend B's token cannot edit Friend A's wish");
  const C = await open("phone");
  ok((await post({ action: "edit", id: aId, name: "Arun", ct: rowOf("Arun")[3], token: hex(32) })).error === "denied", "another device with no token cannot edit A");
  await C.evaluate(() => document.getElementById("writeBtn").click()); await C.waitForSelector("#wishForm", { visible: true });
  ok((await C.$eval("#fName", (e) => e.value)) === "" && (await C.$eval("#fWish", (e) => e.value)) === "", "a different phone gets an empty form, not A's wish");
  await C.close();

  console.log("\n[Offline] edit while offline, then reconnect");
  await A.setOfflineMode(true); const ct1 = rowOf("Arun")[3];
  await A.evaluate(() => document.getElementById("writeBtn").click()); await A.waitForSelector("#wishForm", { visible: true });
  await A.$eval("#fWish", (e) => (e.value = "")); await A.type("#fWish", A_W2 + " (offline tweak)"); await A.click("#fSubmit");
  ok(await toastHas(A, /No connection/), "offline: honest message (not 'success'); wish kept on the phone");
  ok(/Not sent yet/.test(await A.$eval("#myStatus", (e) => e.textContent)) && (await mine(A)).dirty === true && rowOf("Arun")[3] === ct1, "status 'not sent yet'; server unchanged");
  await A.setOfflineMode(false);
  await A.waitForFunction(() => JSON.parse(localStorage.getItem("sky-mine-2027")).dirty === false, { timeout: 30000 });
  ok(rowOf("Arun")[3] !== ct1 && rowOf("Arun")[6] === 2 && rows().length === 2, "back online: synced AUTOMATICALLY, no user action; no duplicate");
  const D = await open("phone"); await D.setOfflineMode(true);
  await submit(D, "Divya", D_W); ok(await toastHas(D, /No connection/), "offline NEW wish: encrypted on-device and queued");
  ok(rows().length === 2, "nothing reached the server while offline");
  await D.setOfflineMode(false);
  await D.waitForFunction(() => JSON.parse(localStorage.getItem("sky-mine-2027")).dirty === false, { timeout: 30000 });
  ok(rows().length === 3 && rows().filter((r) => r[2] === "Divya").length === 1, "reconnected: exactly one new record created automatically");

  console.log("\n[Lost reply] server saved it but the phone never heard back");
  const E = await open("desktop"); ctl.dropNext = true;
  await submit(E, "Esha", E_W); await toastHas(E, /No connection/);
  await E.waitForFunction(() => JSON.parse(localStorage.getItem("sky-mine-2027")).dirty === false, { timeout: 30000 });
  ok(rows().filter((r) => r[2] === "Esha").length === 1 && rows().length === 4, "retry did not create a duplicate (1 record for Esha, 4 total)");

  console.log("\n[Clock cheat] phone clock set +1 day");
  const F = await open("phone", { skewDays: 1 }); await sleep(1500);
  ok(await F.evaluate(() => document.body.classList.contains("locked")) && !/Happy New Year/i.test(await F.$eval("#title", (e) => e.textContent)), "still locked: unlock follows the SERVER clock, not the phone's");
  await F.screenshot({ path: `${SHOTS}/phone-clockcheat.png` });
  await F.close();

  console.log("\n[Tampered record] sheet edited by hand");
  await fetch(`http://127.0.0.1:${PORT}/__tamper?name=Divya`);

  console.log("\n[Before midnight] nothing is readable anywhere");
  ok(JSON.stringify(G.sheets).search(/ORIGINAL|EDITED|PRIVATE|OFFLINE|LOSTREPLY/) === -1, "Sheet: no wish readable");
  await B.screenshot({ path: `${SHOTS}/desktop-locked.png` });
  ok(Date.now() < T, `still before the unlock moment (${Math.round((T - Date.now()) / 1000)} s left)`);

  console.log("\n[Midnight] waiting for the automatic unlock...");
  await sleep(Math.max(0, T - Date.now() - 4000));
  ok(await A.evaluate(() => document.body.classList.contains("locked")), "4 s before midnight: still locked");
  await A.waitForFunction(() => !document.body.classList.contains("locked"), { timeout: 40000 });
  ok(true, `phone page unlocked by itself at ${((Date.now() - T) / 1000).toFixed(1)} s after midnight`);
  await B.waitForFunction(() => !document.body.classList.contains("locked"), { timeout: 40000 });
  ok(/Happy New Year/i.test(await B.$eval("#title", (e) => e.textContent)), "desktop page unlocked by itself; 'Happy New Year 2027!' shown");

  async function read(page, name, expectRe) {
    await tap(page, name);
    const good = await page.waitForFunction((re) => !document.getElementById("modal").hidden && new RegExp(re).test(document.getElementById("letterBody").textContent), { timeout: 30000 }, expectRe.source).then(() => true, () => false);
    const txt = await page.$eval("#letterBody", (e) => e.textContent); await page.click("#modal .btn.small[data-close]"); await sleep(300);
    return { good, txt };
  }
  console.log("\n[After midnight] everyone reads everything");
  let r = await read(A, "Kumar", /Kumar PRIVATE greeting/); ok(r.good, `phone reads Kumar's wish: "${r.txt}"`);
  r = await read(A, "Esha", /Esha LOSTREPLY wish/); ok(r.good, `phone reads Esha's wish: "${r.txt}"`);
  r = await read(A, "Arun", /offline tweak/); ok(r.good, `phone shows A's LATEST edited wish: "${r.txt}"`);
  r = await read(B, "Arun", /Arun EDITED secret wish for everyone \(offline tweak\)/); ok(r.good, "desktop reads A's edited wish");
  r = await read(B, "Esha", /Esha LOSTREPLY wish/); ok(r.good, "desktop reads Esha's wish");
  r = await read(B, "Divya", /could not be opened/); ok(r.good, "tampered record shows a safe 'could not be opened' message, nothing else leaks");
  ok(await A.$eval("#writeBtn", (e) => e.hidden), "write/edit button hidden after midnight");
  ok((await post({ action: "edit", id: aId, name: "Arun", ct: rowOf("Arun")[3], token: m1.token })).error === "closed", "edit after midnight rejected by the server");
  await A.screenshot({ path: `${SHOTS}/phone-unlocked.png` }); await B.screenshot({ path: `${SHOTS}/desktop-unlocked.png` });
  await tap(A, "Kumar"); await sleep(1200); await A.screenshot({ path: `${SHOTS}/phone-letter.png` });

  await browser.close(); server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("E2E CRASH", e); process.exit(2); });
