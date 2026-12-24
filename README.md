# A Sky Full of Wishes – 2027

Friends send a wish from their phone. It is **encrypted on the phone**, stored in **your Google Sheet as ciphertext**,
and **nobody (including you) can read it until 1 Jan 2027, 12:00 AM IST**. At that moment the website decrypts
everything by itself. You do nothing except share the link.

## What happens, step by step (all automatic)

1. Friend opens your link, types name + wish.
2. The wish is saved in **that phone's Local Storage** (so they can see/edit it later) together with a random secret **edit token**.
3. The phone **encrypts the wish** (time-lock encryption, see below) and sends only the ciphertext + a SHA-256 *hash* of the edit token.
4. Apps Script checks it (well-formed, locked to the right midnight, not a duplicate, not past the deadline) and adds a row to your Sheet.
   The friend sees "sealed and saved" **only after the server confirms**. If offline, the wish waits on the phone and is re-sent automatically.
5. Editing = encrypt again + send with the token. The server compares `SHA-256(token)` to the stored hash. Only that phone can edit.
6. At midnight IST the public **drand** network publishes the key for that exact moment. Every open page notices (server clock, not phone clock),
   fetches the key, decrypts all wishes in the visitor's browser, and unlocks the lanterns with fireworks.

Your Sheet before midnight (nothing readable):

| Received | ID | Name | Encrypted wish | Edit-token hash | Updated | Edits |
|---|---|---|---|---|---|---|
| … | 9f3a… | Arun | `-----BEGIN AGE ENCRYPTED FILE-----` … | 4c1e… | | 0 |

**Owner actions needed: none.** The menu *Sky Wishes → Reveal Readable Copy* is optional (it only creates a convenience "Readable" tab after midnight).

## The encryption and key management (and why it is real)

* Library: **tlock** (age + identity-based encryption) on the **drand "quicknet"** randomness network run by the League of Entropy
  (Cloudflare, Protocol Labs, EPFL, Kudelski and others). Chain hash `52db9ba7…e971`, pinned in the code.
* The browser encrypts the wish to a **future drand round** (the first round published at/after 2027-01-01 00:00 IST).
* The **decryption key is that round's BLS signature**. It does **not exist yet**: the network asks for it only when the time comes
  (verified in tests: asking drand for a future round returns `HTTP 425 Too Early`).
* **No key is stored anywhere**: not in Apps Script, not in the Sheet, not in the code, not on any server of yours. There is nothing for you to leak or look up.
  Releasing the key is done by the drand network's own schedule, which is why no manual step is needed.
* Anyone (you, Google, a friend) can download the ciphertext today. It is useless until the round is published, then anyone can open it, which is exactly what you want.
* The server also verifies each ciphertext's header says "round X, quicknet", so nobody can submit a wish that would open early.

## Security: what is and is NOT guaranteed (please read)

**Guaranteed (and tested):**
* Plaintext wishes never reach Apps Script or the Sheet. The Sheet holds ciphertext only.
* You cannot decrypt before midnight: you do not hold a key, because none exists. Same for Google, me, and every visitor.
* Edits are limited to the phone that holds the token; other friends and other devices are refused. Tokens are never in any API response or the Sheet (only their hash).
* The deadline is enforced by Google's server clock (Asia/Kolkata midnight); changing a phone's clock does not unlock anything (the page follows the server clock, and the key does not exist anyway).
* Duplicate submissions (same id, same ciphertext, or a lost-reply retry) never create a second row.
* A hand-edited or corrupted record decrypts to a safe "could not be opened" message.

**Limits you should know:**
1. **Not end-to-end encryption in the strict sense.** The guarantee is about *stored* data. The page's JavaScript is served by *you*. A site owner who deliberately
   changed the code to copy what friends type could capture wishes before encryption. This site does not do that, but the architecture cannot stop a malicious operator. Friends are trusting you not to tamper with the site code. (Deploy from a repo you do not modify after launch.)
2. **Trust in drand.** If a threshold of drand's operators colluded they could publish the key early. If the network were permanently shut down, the wishes could never be opened (there is no backup key by design). It has run since 2023 with many independent operators.
3. **Local Storage is not an account.** If a friend clears browser data or switches phone, they lose the ability to edit (the server has only the token hash). Their wish stays safely sealed on the server.
4. **Names, timing and size are not encrypted** (names appear on the lanterns anyway).
5. **You can still delete or damage rows** in your Sheet (availability), but not read them. Anyone with the link can submit junk (they cannot read anything); the script caps total rows at 3000 and each wish at 500 characters. Delete junk rows in the Sheet by hand.
6. **At midnight the viewer's phone needs internet** to reach drand (4 mirrors are tried). If it cannot, the page retries every 3 seconds.
7. If friends' browsers have no `crypto.subtle` (non-https, very old browsers) they get a clear message instead of an unencrypted send.

## Deployment (≈15 minutes, free)

**A. Google Sheet + script**
1. sheets.google.com → blank sheet.
2. Extensions → Apps Script → delete the sample code → paste **all of `apps-script.gs`** → Save.
   (Previously deployed the older version of this project? Use a **new** Sheet; old rows are not compatible, and delete any `SEAL_KEY` script property.)
3. Check the top of the script: `UNLOCK_ISO = "2027-01-01T00:00:00+05:30"` (do not change unless you want another moment).
4. Deploy → New deployment → *Web app* → Execute as **Me**, access **Anyone** → Deploy → authorise → copy the **Web app URL**.

**B. Website**
1. Put the URL into `messages.js` → `sheetUrl: "…"`. (`unlockAtISO` there must equal `UNLOCK_ISO` in the script.)
2. Upload this folder (index.html, style.css, script.js, messages.js, `vendor/skylock.js`) to GitHub Pages / Netlify / Cloudflare Pages. (`tests/` and `vendor-src/` are optional.)
3. *(Optional, for the Reveal menu only)* put your site URL (no trailing slash) in `SITE_URL` at the top of the script, then Deploy → Manage deployments → Edit → New version.

**C. Dress rehearsal (strongly recommended, 10 minutes)**
1. Make a *copy* of the Sheet (new script, new URL). In its script set `UNLOCK_ISO` to **10 minutes from now** (IST, e.g. `2026-12-26T21:40:00+05:30`), deploy; use the same value as `unlockAtISO` in a test copy of `messages.js`.
2. Send wishes from two phones, edit one, switch one phone to airplane mode and edit again, then reconnect. Watch the Sheet fill with ciphertext only.
3. Wait for the moment: both phones unlock and read everything by themselves.
4. Throw the copy away. Keep the real Sheet/script at the 2027 values.

**D. Share the link.** That is all.

## Testing that was run (before delivery)

* `node tests/server.test.js` — 38 checks on the real `apps-script.gs` (Google services faked) with real ciphertext from the shipped `vendor/skylock.js` and the live drand network.
* `node tests/e2e.test.js` — 40 checks in real Chrome, phone viewport + desktop, against the real script: submit, refresh, edit, other friend / other device refused, offline edit, offline new wish, lost-reply retry, phone clock +1 day, hand-tampered record, automatic unlock at the configured moment (observed 0.2 s after), everyone reads everything, edits refused after.
  (Needs `npm i puppeteer-core` and Chrome; see the top of the file.)

**Not tested (could not be tested here, so check in the dress rehearsal):** the deployed Google Apps Script web app itself (real Google redirects / quotas / permissions), the "Reveal Readable Copy" sidebar inside Google Sheets (its server functions are tested, the sidebar page is not), and real iPhone Safari / real Android Chrome devices (Chrome with phone viewport, touch and user-agent emulation was used).

## Rebuilding `vendor/skylock.js` (optional)
Source: `vendor-src/entry.js`. `npm i tlock-js esbuild` then
`npx esbuild entry.js --bundle --minify --format=iife --target=es2020 --pure:console.log --define:global=window --outfile=vendor/skylock.js`.

## Demo mode
With `sheetUrl: ""` the site works in a single browser only (wishes are still encrypted, stored in that browser's Local Storage, and there is no server-side deadline). Use it to try the design.
