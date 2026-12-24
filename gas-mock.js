// Runs the REAL apps-script.gs inside Node, faking only Google's services (Sheets, Lock, Utilities, ContentService).
const fs = require("fs"), vm = require("vm"), crypto = require("crypto");

function load({ unlockISO, nowMs, siteUrl = "", liveClock = false }) {
  const sheets = {};                                   // name -> 2D array (row 0 = header)
  const state = { now: nowMs, alerts: [] };
  if (liveClock) { const real = Date.now.bind(Date); Object.defineProperty(state, "now", { get: () => real() }); }
  const sb = (arr) => arr.map((b) => (b > 127 ? b - 256 : b));
  const mkSheet = (name) => {
    const rows = sheets[name] = [];
    const sh = {
      appendRow: (r) => { rows.push(r.slice()); },
      getLastRow: () => rows.length,
      clear: () => { rows.length = 0; },
      getRange: (r, c, nr = 1, nc = 1) => ({
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? "")),
        setValues: (v) => v.forEach((row, i) => row.forEach((x, j) => { (rows[r - 1 + i] = rows[r - 1 + i] || [])[c - 1 + j] = x; })),
      }),
    };
    return sh;
  };
  const objs = {};
  const ss = { getSheetByName: (n) => objs[n] || null, insertSheet: (n) => (objs[n] = mkSheet(n)) };
  class MDate extends Date {
    constructor(...a) { if (a.length === 0) super(state.now); else super(...a); }
    static now() { return state.now; }
  }
  const ctx = {
    Date: MDate, JSON, Math, Number, String, Array, Object, RegExp, Error, console,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, getUi: () => ({ alert: (m) => state.alerts.push(m), createMenu: () => ({ addItem() { return this; }, addToUi() {} }), showSidebar: (h) => state.alerts.push("SIDEBAR:" + h) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    HtmlService: { createHtmlOutput: (h) => ({ setTitle() { return h; }, h }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" },
      computeDigest: (alg, s) => sb([...crypto.createHash("sha256").update(s, "utf8").digest()]),
      base64Decode: (s) => { if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error("bad base64"); return sb([...Buffer.from(s, "base64")]); },
      newBlob: (bytes) => ({ getDataAsString: (cs) => Buffer.from(bytes.map((b) => b & 255)).toString(cs === "utf8" ? "utf8" : "latin1") }),
    },
  };
  vm.createContext(ctx);
  let src = fs.readFileSync(__dirname + "/../apps-script.gs", "utf8");
  src = src.replace(/const UNLOCK_ISO = "[^"]*"/, `const UNLOCK_ISO = "${unlockISO}"`).replace(/const SITE_URL   = "[^"]*"/, `const SITE_URL   = "${siteUrl}"`);
  vm.runInContext(src + "\n;this.__api={doGet,doPost,reveal,getRowsForReveal,writeReadable,ROUND,UNLOCK_MS,CHAIN_HASH};", ctx);
  const api = ctx.__api;
  const parse = (o) => JSON.parse(o.text);
  return {
    state, sheets, api, src,
    get: () => parse(api.doGet()),
    post: (obj) => parse(api.doPost({ postData: { contents: typeof obj === "string" ? obj : JSON.stringify(obj) } })),
  };
}
module.exports = { load };
