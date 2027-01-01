// No network, real email binding or Cloudflare account required.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const read = name => fs.readFileSync(__dirname + "/../" + name, "utf8");
const cfg = JSON.parse(read("wrangler.jsonc"));
assert.equal(cfg.main, "worker.js");
assert.deepEqual(cfg.assets.run_worker_first, ["/api/*"]);
assert.equal(cfg.assets.binding, "ASSETS");
assert.equal(cfg.assets.not_found_handling, "404-page");
assert.equal(cfg.workers_dev, false);
const limit = cfg.ratelimits.find(x => x.name === "CONTACT_RL");
assert.deepEqual(limit.simple, {limit: 3, period: 60});
assert.ok(cfg.send_email.some(x => x.name === "CONTACT_EMAIL"));
for (const path of ["tests/**", ".git/**", "worker.js", "wrangler.jsonc"])
  assert.ok(read(".assetsignore").split("\n").includes(path));
const headers = new Headers(read("_headers").trim().split("/*\n")[1].trim().split("\n").map(line => {
  const i = line.indexOf(":");
  return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
}));
assert.equal(headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains; preload");
assert.equal(headers.get("content-security-policy"),
  "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests");
assert.match(headers.get("content-security-policy-report-only"), /^default-src 'self'; script-src .*object-src 'none'$/);
assert.equal(headers.get("x-content-type-options"), "nosniff");
assert.equal(headers.get("x-frame-options"), "SAMEORIGIN");
assert.equal(headers.get("referrer-policy"), "strict-origin-when-cross-origin");
assert.match(headers.get("permissions-policy"), /camera=\(\), microphone=\(\), geolocation=\(\)/);
const worker = vm.runInNewContext(read("worker.js")
  .replace('import { EmailMessage } from "cloudflare:email";', "")
  .replace("export default", "const worker =") + "\nworker",
  { URL, Headers, Response, TextEncoder, crypto: require("node:crypto"), btoa, EmailMessage: class {} });
(async () => {
  let calls = 0, sent = 0;
  const env = {
    CONTACT_RL: { async limit({key}) {
      assert.equal(key, "contact:192.0.2.1");
      return { success: ++calls <= limit.simple.limit };
    } },
    CONTACT_EMAIL: { async send() { sent++; } },
    ASSETS: { fetch(r) { assert.equal(new URL(r.url).pathname, "/api/unknown"); return new Response("", {status:404}); } }
  };
  const get = path => worker.fetch(new Request("https://example.invalid" + path), env);
  assert.equal((await get("/api/unknown")).status, 404);
  assert.equal((await get("/api/contact")).status, 405);
  const post = (origin = "https://takehomelab.co.uk") => worker.fetch(new Request("https://example.invalid/api/contact", {
    method:"POST", headers:{origin, "cf-connecting-ip":"192.0.2.1", accept:"application/json"},
    body:new URLSearchParams({name:"Example", email:"test@example.invalid", topic:"guide", message:"Local mock only."})
  }), env);
  assert.equal((await post("https://example.invalid")).status, 403);
  assert.equal(calls, 0);
  for (const expected of [200, 200, 200, 429]) {
    const res = await post();
    assert.equal(res.status, expected);
    assert.equal((await res.json()).code, expected === 429 ? "rate" : "ok");
    assert.equal(res.headers.get("x-robots-tag"), "noindex");
    assert.equal(res.headers.get("cache-control"), "no-store");
    for (const [key,value] of headers) assert.equal(res.headers.get(key), value, key);
  }
  assert.equal(calls, 4);
  assert.equal(sent, 3);
  console.log("PASS API routing, configured limits, mock refusal before email and header parity");
})();
