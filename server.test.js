// Tests the REAL apps-script.gs + the REAL shipped vendor/skylock.js (live drand network).
globalThis.window = globalThis;
require("../vendor/skylock.js");
const crypto = require("crypto");
const { load } = require("./gas-mock");

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  PASS", m); } else { fail++; console.log("  FAIL", m); } };
const hex = (n) => crypto.randomBytes(n).toString("hex");
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

(async () => {
  // Unlock moment = 60 s ago (real time), so the real drand beacon already exists for the "after midnight" checks.
  const T = Math.floor((Date.now() - 60000) / 1000) * 1000;
  const iso = new Date(T + 19800000).toISOString().slice(0, 19) + "+05:30";
  const S = load({ unlockISO: iso, nowMs: T - 3600e3 });            // server clock: 1 hour BEFORE unlock
  const ROUND = SkyLock.roundFor(T);
  ok(S.api.ROUND === ROUND, `server round (${S.api.ROUND}) equals client round (${ROUND})`);

  const seal = (w, e = "", round = ROUND) => SkyLock.encrypt({ w, e }, round);
  const A = { id: hex(16), token: hex(32), wish: "Arun's SECRET wish: love you all", name: "Arun" };
  const B = { id: hex(16), token: hex(32), wish: "Kumar's PRIVATE note", name: "Kumar" };
  A.ct = await seal(A.wish, "🌟"); B.ct = await seal(B.wish);

  console.log("\n[1] create / storage");
  ok(S.post({ action: "create", id: A.id, name: A.name, ct: A.ct, th: sha(A.token) }).ok === true, "Friend A create accepted");
  ok(S.post({ action: "create", id: B.id, name: B.name, ct: B.ct, th: sha(B.token) }).ok === true, "Friend B create accepted");
  const dump = JSON.stringify(S.sheets);
  ok(!dump.includes("SECRET") && !dump.includes("PRIVATE") && !dump.includes("love you"), "Sheet contains NO plaintext");
  ok(!dump.includes(A.token) && !dump.includes(B.token), "Sheet contains no raw edit token (only its hash)");
  ok(S.sheets.Wishes[0].join("|").includes("Encrypted wish") && S.sheets.Wishes[1][2] === "Arun" && S.sheets.Wishes[1][3].startsWith("-----BEGIN AGE ENCRYPTED FILE-----"), "Sheet shows Name + encrypted block");
  ok(!/PropertiesService/.test(S.src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), "Script code never touches Script Properties (no key stored)");

  console.log("\n[2] duplicates");
  ok(S.post({ action: "create", id: A.id, name: "x", ct: await seal("other"), th: sha("t") }).error === "duplicate", "same submission id rejected");
  ok(S.post({ action: "create", id: hex(16), name: "x", ct: A.ct, th: sha("t") }).error === "duplicate", "replayed ciphertext rejected");
  ok(S.get().wishes.length === 2, "exactly 2 records after duplicate attempts");

  console.log("\n[3] ownership / editing");
  const A2 = await seal("Arun's EDITED wish", "🎉");
  ok(S.post({ action: "edit", id: A.id, name: "Arun", ct: A2, token: B.token }).error === "denied", "Friend B cannot edit Friend A's wish");
  ok(S.post({ action: "edit", id: A.id, name: "Arun", ct: A2, token: hex(32) }).error === "denied", "random token cannot edit");
  ok(S.post({ action: "edit", id: hex(16), name: "x", ct: A2, token: A.token }).error === "denied", "unknown id gives the same 'denied' (no id probing)");
  ok(S.sheets.Wishes[1][3] === A.ct, "record unchanged after failed edits");
  ok(S.post({ action: "edit", id: A.id, name: "Arun K", ct: A2, token: A.token }).ok === true, "owner edit with correct token accepted");
  ok(S.sheets.Wishes[1][3] === A2 && S.sheets.Wishes[1][2] === "Arun K" && S.sheets.Wishes[1][6] === 1, "edit replaced the ENCRYPTED record (edit count 1)");
  ok(S.get().wishes.length === 2, "edit did not create a duplicate row");

  console.log("\n[4] malformed / tampered / wrong-round ciphertext");
  const wrongRound = await seal("early", "", ROUND - 20);               // someone tries to make a wish that opens EARLY
  ok(S.post({ action: "create", id: hex(16), name: "evil", ct: wrongRound, th: sha("z") }).error === "bad_request", "wish locked to a different (earlier) round rejected");
  ok(S.post({ action: "create", id: hex(16), name: "evil", ct: "hello plaintext wish", th: sha("z") }).error === "bad_request", "plaintext (non-ciphertext) rejected");
  ok(S.post({ action: "create", id: hex(16), name: "evil", ct: "x".repeat(9000), th: sha("z") }).error === "bad_request", "oversized rejected");
  ok(S.post({ action: "create", id: "../../etc", name: "evil", ct: A2, th: sha("z") }).error === "bad_request", "bad id rejected");
  ok(S.post("not json").error === "bad_request", "invalid JSON handled safely");
  ok(S.post({ action: "create", id: hex(16), name: "=HYPERLINK(\"http://x\")", ct: await seal("f"), th: sha("q") }).ok && S.sheets.Wishes[3][2].startsWith("'="), "spreadsheet formula in name neutralised");

  console.log("\n[5] public API leaks nothing secret");
  const pub = JSON.stringify(S.get());
  ok(!pub.includes(sha(A.token)) && !pub.includes(A.token) && !pub.includes("\"th\""), "list contains no edit token / token hash");
  ok(!pub.includes("SECRET") && !pub.includes("EDITED"), "list contains no plaintext");
  ok(S.get().wishes.every((w) => w.ct.startsWith("-----BEGIN AGE")), "list contains ciphertext only");

  console.log("\n[6] before midnight: nobody can read");
  ok(S.get().unlockMs === T, "server reports unlock instant = configured IST midnight");
  const fut = SkyLock.roundFor(Date.now() + 3600e3);
  const r = await fetch(`https://api.drand.sh/${SkyLock.chainHash}/public/${fut}`);
  ok(r.status === 425, `drand has NO key for a future round (HTTP ${r.status} Too Early)`);
  const futCt = await seal("future", "", fut);
  let refused = false; try { await SkyLock.decrypt(futCt); } catch (e) { refused = true; }
  ok(refused, "future-round ciphertext cannot be decrypted by anyone holding all source code + sheet");
  S.api.reveal();
  ok(S.state.alerts.some((a) => /Sealed until/.test(a)), "'Reveal Readable Copy' refuses before unlock time");
  let threw = 0; try { S.api.getRowsForReveal(); } catch (e) { threw++; } try { S.api.writeReadable([]); } catch (e) { threw++; }
  ok(threw === 2, "getRowsForReveal / writeReadable throw before unlock");

  console.log("\n[7] after midnight (server clock moved past unlock)");
  S.state.now = T + 5000;
  ok(S.post({ action: "edit", id: A.id, name: "A", ct: await seal("late"), token: A.token }).error === "closed", "edit after deadline rejected (even with valid token)");
  ok(S.post({ action: "create", id: hex(16), name: "late", ct: await seal("late"), th: sha("l") }).error === "closed", "new wish after deadline rejected");
  const got = {}; for (const w of S.get().wishes) { try { got[w.name] = (await SkyLock.decrypt(w.ct)).w; } catch (e) { got[w.name] = "ERR " + e.message; } }
  ok(got["Arun K"] === "Arun's EDITED wish" && got["Kumar"] === B.wish, "all wishes decrypt after unlock with the public beacon (edited text shown)");

  console.log("\n[8] Reveal Readable Copy (optional menu)");
  S.api.reveal();
  ok(S.state.alerts.some((a) => /Set SITE_URL/.test(a)), "menu reveal() needs SITE_URL (guard works)");
  const before1 = JSON.stringify(S.sheets.Wishes);
  const rows = S.api.getRowsForReveal(); const out = [];
  for (const r of rows) out.push({ received: r.received, name: r.name, emoji: "", wish: (await SkyLock.decrypt(r.ct)).w });
  S.api.writeReadable(out);
  ok(S.sheets.Readable.length === rows.length + 1 && S.sheets.Readable.some((r) => r[3] === B.wish), "'Readable' tab created with decrypted wishes");
  ok(JSON.stringify(S.sheets.Wishes) === before1, "original encrypted 'Wishes' data unchanged");

  console.log("\n[9] tampered record (owner edits the sheet by hand)");
  const row = S.sheets.Wishes[2]; const body = row[3].split("\n"); body[3] = body[3].slice(0, 5) + (body[3][5] === "A" ? "B" : "A") + body[3].slice(6); row[3] = body.join("\n");
  let tampered = false; try { await SkyLock.decrypt(row[3]); } catch (e) { tampered = true; }
  ok(tampered, "modified ciphertext fails to decrypt and exposes nothing");

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("TEST CRASH", e); process.exit(2); });
