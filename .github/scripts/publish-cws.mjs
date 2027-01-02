// Uploads store.zip to the Chrome Web Store (API v2) and submits it for review.
// Signs in as a Google service account, so there is no refresh token to expire.
import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";

const API = process.env.CWS_API_BASE || "https://chromewebstore.googleapis.com";
const TOKEN_URL = process.env.CWS_TOKEN_URL || "https://oauth2.googleapis.com/token";
const POLL_MS = Number(process.env.CWS_POLL_MS || 5000);

const fail = (msg) => { console.log(`::error::${msg.replace(/\n/g, " ")}`); process.exit(1); };
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");

async function call(what, url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  let body = {};
  try { body = JSON.parse(text); } catch {}
  if (!res.ok) fail(`${what} failed (${res.status}): ${body.error?.message || body.error_description || body.error || text.slice(0, 300)}`);
  return body;
}

let key;
try { key = JSON.parse(process.env.CWS_SERVICE_ACCOUNT_KEY); } catch { fail("CWS_SERVICE_ACCOUNT_KEY is not valid JSON. Paste the whole key file, from { to }."); }
if (!key.client_email || !key.private_key) fail("CWS_SERVICE_ACCOUNT_KEY is not a service account key file.");

const now = Math.floor(Date.now() / 1000);
const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
  iss: key.client_email, scope: "https://www.googleapis.com/auth/chromewebstore",
  aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 1800
})}`;
const signature = createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url");
const { access_token } = await call("Google sign-in", TOKEN_URL, {
  method: "POST",
  body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` })
});

const headers = { Authorization: `Bearer ${access_token}` };
const item = `v2/publishers/${process.env.CWS_PUBLISHER_ID.trim()}/items/${process.env.CWS_EXTENSION_ID.trim()}`;

// Status only: read what the store has, change nothing.
if (process.argv[2] === "status") {
  console.log(JSON.stringify(await call("Status check", `${API}/${item}:fetchStatus`, { headers }), null, 2));
  process.exit(0);
}

let state = (await call("Upload", `${API}/upload/${item}:upload`, {
  method: "POST", headers: { ...headers, "Content-Type": "application/zip" }, body: await readFile("store.zip")
})).uploadState;
for (let i = 0; /IN_PROGRESS/.test(state || "") && i < 60; i++) {
  await new Promise((r) => setTimeout(r, POLL_MS));
  const s = await call("Status check", `${API}/${item}:fetchStatus`, { headers });
  state = s.lastAsyncUploadState || s.uploadState;
}
if (!/^SUCCEEDED$|^SUCCESS$/.test(state || "")) fail(`The store did not accept the package (state: ${state || "unknown"}).`);
console.log("Uploaded.");

const published = await call("Submit for review", `${API}/${item}:publish`, { method: "POST", headers });
console.log(`Submitted for review. Store state: ${published.state || "not given"}`);
