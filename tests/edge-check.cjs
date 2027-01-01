// Manual supplement to the shared availability monitor. No scheduler or notifications.
// Reuse its homepage and security.txt responses via inspect(), or run one sample:
// node tests/edge-check.cjs --sample [previous-state.json] > next-state.json
// Keep snapshots outside the static directory. Only status codes by check are stored.
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const host = "takehomelab.co.uk";
const origin = "https://" + host;
const config = fs.readFileSync(__dirname + "/../_headers", "utf8");
const policy = key => config.split("\n").find(s => s.trim().startsWith(key + ":")).split(": ").slice(1).join(": ");
const expiry = (value, now, warn) => {
  const days = (Date.parse(value) - now) / 86400000;
  return !Number.isFinite(days) ? "invalid" : days <= 7 ? "critical" : days <= warn ? "warning" : "ok";
};
function inspect({redirect, www, home, security}, now = Date.now()) {
  const canonical = r => !r ? "unknown" :
    [301,308].includes(r.status) && r.headers.location === origin + "/" ? "ok" : "redirect";
  const result = {http:canonical(redirect), www:canonical(www),
    certificate: home?.until ? expiry(home.until, now, 21) : home?.tlsError ? "invalid" : "unknown",
    hsts:"unknown", csp:"unknown", reportOnly:"unknown", calculator:"unknown", disclosure:"unknown"};
  // Availability failures already belong to the shared monitor.
  if (home?.status === 200) {
    const h = home.headers;
    result.hsts = /^max-age=31536000; includeSubDomains(; preload)?$/i.test(h["strict-transport-security"]) ? "ok" : "policy";
    result.csp = h["content-security-policy"] === policy("Content-Security-Policy") ? "ok" : "policy";
    result.reportOnly = h["content-security-policy-report-only"] === policy("Content-Security-Policy-Report-Only") ? "ok" : "policy";
    result.calculator = ['id="calculator"', 'id="th-form"', 'id="out-annual"', 'src="js/tax.js"']
      .every(s => home.body.includes(s)) ? "ok" : "missing";
  }
  if (security?.status === 200) {
    const value = security.body.match(/^Expires: (\S+)\s*$/mi)?.[1];
    result.disclosure = expiry(value, now, 30);
  }
  return result;
}
function changes(previous, current) {
  const events = [];
  const state = {};
  for (const [key, value] of Object.entries(current)) {
    const prior = previous[key];
    state[key] = value;
    if (prior === value || (!prior && value === "ok")) continue;
    const type = value === "ok" ? (prior === "unknown" ? "RESTORED" : "RECOVERED") :
      value === "unknown" ? "UNAVAILABLE" : value === "warning" ? "WARN" : "FAIL";
    events.push(type + " " + key + " " + value);
  }
  return {state,events};
}
function request(url, method) {
  return new Promise(resolve => {
    const transport = url.startsWith("https:") ? https : http;
    const req = transport.request(url, {method, signal:AbortSignal.timeout(10000)}, res => {
      const until = res.socket.getPeerCertificate?.().valid_to;
      let body = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { body += chunk; if (body.length > 250000) res.destroy(); });
      res.on("close", () => resolve(res.complete ? {status:res.statusCode,headers:res.headers,until,body} : null));
      res.on("error", () => resolve(null));
    });
    req.on("error", e => resolve(/CERT|TLS.*ALTNAME/.test(e.code || "") ? {tlsError:true} : null));
    req.end();
  });
}
if (require.main === module && process.argv[2] === "--sample") {
  (async () => {
    const previous = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3],"utf8")).state : {};
    const current = inspect({
      redirect: await request("http://" + host + "/", "HEAD"),
      www: await request("https://www." + host + "/", "HEAD"),
      home: await request(origin + "/", "GET"),
      security: await request(origin + "/.well-known/security.txt", "GET"),
    });
    console.log(JSON.stringify(changes(previous,current), null, 2));
  })();
}
module.exports = {inspect, changes};
