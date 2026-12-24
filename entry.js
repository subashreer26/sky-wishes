// Browser bundle entry (esbuild -> vendor/skylock.js, exposes window.SkyLock).
// Time-lock encryption (tlock) on the drand "quicknet" public randomness network.
//  - encrypt(): needs NO network (chain parameters are pinned below), so offline phones can seal wishes.
//  - decrypt(): needs the drand beacon for the unlock round; it does not exist before that moment.
import { timelockEncrypt, timelockDecrypt, defaultChainInfo, Buffer } from "tlock-js";

const HOSTS = ["https://api.drand.sh", "https://api2.drand.sh", "https://api3.drand.sh", "https://drand.cloudflare.com"];
const beacons = new Map();               // every wish shares one round -> fetch its beacon once

async function fetchRound(round) {
  let last;
  for (const h of HOSTS) {
    try {
      const r = await fetch(`${h}/${defaultChainInfo.hash}/public/${round}`);
      if (r.ok) return await r.json();
      last = new Error(r.status === 425 ? "too early" : "drand HTTP " + r.status);
      if (r.status === 425) break;       // the key genuinely does not exist yet; no point trying mirrors
    } catch (e) { last = e; }
  }
  throw last;
}

// Pinned chain: parameters + public key are fixed in code. The library BLS-verifies every beacon against this key.
const client = {
  options: { disableBeaconVerification: false, noCache: false },
  chain: () => ({ baseUrl: HOSTS[0] + "/" + defaultChainInfo.hash, info: async () => defaultChainInfo }),
  latest: () => { throw new Error("not used"); },
  get: (round) => {
    if (!beacons.has(round)) beacons.set(round, fetchRound(round).catch((e) => { beacons.delete(round); throw e; }));
    return beacons.get(round);
  },
};

const G = defaultChainInfo.genesis_time * 1000, P = defaultChainInfo.period * 1000;

window.SkyLock = {
  chainHash: defaultChainInfo.hash,
  roundFor: (ms) => Math.ceil((ms - G) / P) + 1,          // first round published at/after ms
  roundTime: (round) => G + (round - 1) * P,              // moment that round's key is published
  ready: (round) => client.get(round).then(() => true),   // rejects while the round's key does not exist yet
  encrypt: async (obj, round) => timelockEncrypt(round, Buffer.from(JSON.stringify(obj), "utf8"), client),
  decrypt: async (armored) => JSON.parse((await timelockDecrypt(armored, client)).toString("utf8")),
};
