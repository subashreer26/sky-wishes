/**
 * A Sky Full of Wishes – 2027  ·  Google Apps Script backend
 *
 * THIS SCRIPT HOLDS NO SECRET KEY. Wishes are time-lock encrypted in the friend's browser
 * (tlock / drand "quicknet"). The decryption key is a signature that the drand network
 * publishes for one specific round (= midnight IST) and that does not exist before then.
 * The script only: stores ciphertext, checks ownership tokens, and enforces the deadline.
 */

// ---- Settings (must match messages.js) ----------------------------------------------------
const UNLOCK_ISO = "2027-01-01T00:00:00+05:30";   // Jan 1, 12:00 AM IST (Asia/Kolkata, UTC+5:30)
const SITE_URL   = "";                            // your published site, no trailing slash, e.g. https://you.github.io/sky
// ---- drand quicknet constants (public, fixed) ---------------------------------------------
const GENESIS_S  = 1692803367, PERIOD_S = 3;
const CHAIN_HASH = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";
// ---- Derived -------------------------------------------------------------------------------
const UNLOCK_MS = new Date(UNLOCK_ISO).getTime();
const ROUND = Math.ceil((UNLOCK_MS - GENESIS_S * 1000) / (PERIOD_S * 1000)) + 1;   // first round published at/after unlock
const TAB = "Wishes", READABLE = "Readable";
const MAX_ROWS = 3000, MAX_EDITS = 50;

function tab_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(TAB);
  if (!sh) {
    sh = ss.insertSheet(TAB);
    sh.appendRow(["Received", "ID", "Name", "Encrypted wish", "Edit-token hash", "Updated", "Edits"]);
  }
  return sh;
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail_(code) { return out_({ ok: false, error: code }); }
function safe_(s, max) {                          // trim, cap, neutralise spreadsheet formulas
  s = String(s == null ? "" : s).trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
function sha256hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ("0" + (b & 255).toString(16)).slice(-2); }).join("");
}
function same_(a, b) {                            // constant-time string compare
  if (a.length !== b.length) return false;
  var d = 0; for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Accept only a well-formed age/tlock ciphertext locked to EXACTLY our unlock round.
// (We read the public header only; we cannot and do not decrypt anything.)
function ctOk_(ct) {
  if (typeof ct !== "string" || ct.length < 100 || ct.length > 8000) return false;
  if (!/^-----BEGIN AGE ENCRYPTED FILE-----\n[A-Za-z0-9+\/=\n]+\n-----END AGE ENCRYPTED FILE-----\n?$/.test(ct)) return false;
  var body = ct.split("\n").filter(function (l) { return l && l.indexOf("-----") !== 0; }).join("");
  var head;
  try { head = Utilities.newBlob(Utilities.base64Decode(body)).getDataAsString("ISO-8859-1").slice(0, 200); }
  catch (e) { return false; }
  var m = /^age-encryption\.org\/v1\n-> tlock (\d+) ([0-9a-f]{64})\n/.exec(head);
  return !!m && Number(m[1]) === ROUND && m[2] === CHAIN_HASH;
}

// ---- Website: list (ciphertext only; useless before the drand round exists) ----------------
function doGet() {
  const sh = tab_(), n = sh.getLastRow() - 1;
  const rows = n > 0 ? sh.getRange(2, 1, n, 4).getValues() : [];
  return out_({
    now: Date.now(), unlockMs: UNLOCK_MS, round: ROUND,   // authoritative server clock for the page
    wishes: rows.map(function (r) {
      return { id: r[1], name: r[2], ct: r[3], t: r[0] instanceof Date ? r[0].getTime() : 0 };
    }),
  });
}

// ---- Website: create / edit ---------------------------------------------------------------
function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return fail_("bad_request"); }
  if (Date.now() >= UNLOCK_MS) return fail_("closed");                     // server clock, not the device's
  if (!d || !/^[0-9a-f]{32}$/.test(d.id || "") || !ctOk_(d.ct)) return fail_("bad_request");
  const name = safe_(d.name, 30);
  if (!name) return fail_("bad_request");

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = tab_(), n = sh.getLastRow() - 1;
    const ids = n > 0 ? sh.getRange(2, 2, n, 1).getValues().map(function (r) { return r[0]; }) : [];
    const at = ids.indexOf(d.id);

    if (d.action === "create") {
      if (!/^[0-9a-f]{64}$/.test(d.th || "")) return fail_("bad_request");
      if (at !== -1) return fail_("duplicate");                            // same submission id replayed
      if (n >= MAX_ROWS) return fail_("full");
      const cts = n > 0 ? sh.getRange(2, 4, n, 1).getValues() : [];
      for (var i = 0; i < cts.length; i++) if (cts[i][0] === d.ct) return fail_("duplicate");
      sh.appendRow([new Date(), d.id, name, d.ct, d.th, "", 0]);
      return out_({ ok: true });
    }

    if (d.action === "edit") {
      if (!/^[0-9a-f]{64}$/.test(d.token || "")) return fail_("denied");
      if (at === -1) return fail_("denied");                               // same answer as a wrong token
      const row = at + 2, rec = sh.getRange(row, 1, 1, 7).getValues()[0];
      if (!same_(sha256hex_(d.token), String(rec[4]))) return fail_("denied");   // ownership proof
      if (Number(rec[6]) >= MAX_EDITS) return fail_("too_many_edits");
      sh.getRange(row, 3, 1, 2).setValues([[name, d.ct]]);
      sh.getRange(row, 6, 1, 2).setValues([[new Date(), Number(rec[6]) + 1]]);
      return out_({ ok: true });
    }
    return fail_("bad_request");
  } finally { lock.releaseLock(); }
}

// ---- Owner menu: Sky Wishes > Reveal Readable Copy (only after the unlock time) -------------
function onOpen() {
  SpreadsheetApp.getUi().createMenu("Sky Wishes").addItem("Reveal Readable Copy", "reveal").addToUi();
}
function reveal() {
  const ui = SpreadsheetApp.getUi();
  if (Date.now() < UNLOCK_MS) { ui.alert("Sealed until Jan 1 midnight IST (" + UNLOCK_ISO + "). Nothing can be revealed yet."); return; }
  if (!SITE_URL) { ui.alert("Set SITE_URL at the top of the script first."); return; }
  // Decryption happens in YOUR browser (inside this sidebar) using the public drand beacon, not on Google's servers.
  const html = '<div style="font:14px sans-serif;padding:10px"><b>Revealing...</b><p id="s">Loading decryptor</p></div>' +
    '<script src="' + SITE_URL + '/vendor/skylock.js"></script><script>' +
    'const s=document.getElementById("s");' +
    'const call=(f,a)=>new Promise((ok,no)=>{const r=google.script.run.withSuccessHandler(ok).withFailureHandler(no);a===undefined?r[f]():r[f](a)});' +
    '(async()=>{try{if(!window.SkyLock)throw new Error("Could not load skylock.js from SITE_URL");' +
    'const rows=await call("getRowsForReveal");const out=[];let bad=0;' +
    'for(let i=0;i<rows.length;i++){s.textContent="Decrypting "+(i+1)+" of "+rows.length;const r=rows[i];' +
    'try{const p=await SkyLock.decrypt(r.ct);out.push({received:r.received,name:r.name,emoji:String(p.e||""),wish:String(p.w||"")});}' +
    'catch(e){bad++;out.push({received:r.received,name:r.name,emoji:"",wish:"(could not be decrypted)"});}}' +
    'await call("writeReadable",out);s.textContent="Done: "+(rows.length-bad)+" readable, "+bad+" failed. See the Readable tab.";}' +
    'catch(e){s.textContent="Error: "+(e&&e.message||e);}})();</script>';
  ui.showSidebar(HtmlService.createHtmlOutput(html).setTitle("Reveal wishes"));
}
function getRowsForReveal() {
  if (Date.now() < UNLOCK_MS) throw new Error("Sealed until the unlock time.");
  const sh = tab_(), n = sh.getLastRow() - 1;
  const rows = n > 0 ? sh.getRange(2, 1, n, 4).getValues() : [];
  return rows.map(function (r) { return { received: String(r[0]), name: r[2], ct: r[3] }; });
}
function writeReadable(rows) {
  if (Date.now() < UNLOCK_MS) throw new Error("Sealed until the unlock time.");   // the 'Readable' tab cannot be written early
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const out = ss.getSheetByName(READABLE) || ss.insertSheet(READABLE);
  out.clear();                                                                    // only this tab; "Wishes" is never touched
  const data = [["Received", "Name", "Emoji", "Wish"]].concat(rows.map(function (r) {
    return [safe_(r.received, 40), safe_(r.name, 30), safe_(r.emoji, 8), safe_(r.wish, 500)];
  }));
  out.getRange(1, 1, data.length, 4).setValues(data);
}
