const {inspect, changes} = require("./edge-check.cjs");
const assert = require("node:assert/strict");
const read = file => require("node:fs").readFileSync(__dirname + "/../" + file, "utf8");
const now = Date.parse("2027-01-01T00:00:00Z");
const redirect = {status:301,headers:{location:"https://takehomelab.co.uk/"}};
const headers = Object.fromEntries(read("_headers").trim().split("/*\n")[1].trim().split("\n").map(line => {
  const i = line.indexOf(":");
  return [line.slice(0,i).trim().toLowerCase(), line.slice(i+1).trim()];
}));
headers["strict-transport-security"] = "max-age=31536000; includeSubDomains";
const sample = {redirect, www:redirect, home:{status:200,body:read("index.html"),headers,until:"2027-02-18"},
  security:{status:200,body:"Expires: 2027-12-01T00:00:00Z\n"}};
const ok = inspect(sample,now);
assert.ok(Object.values(ok).every(v => v === "ok"));
assert.deepEqual(changes({},ok).events, []);
const bad = inspect({...sample, home:{...sample.home, headers:{...headers,"content-security-policy":"private fixture"}}},now);
assert.deepEqual(changes(ok,bad).events, ["FAIL csp policy"]);
assert.deepEqual(changes(bad,bad).events, []);
assert.deepEqual(changes(bad,ok).events, ["RECOVERED csp ok"]);
const unavailable = inspect({},now);
assert.ok(Object.values(unavailable).every(v => v === "unknown"));
assert.deepEqual(changes(unavailable,unavailable).events, []);
assert.equal(inspect({...sample,home:{tlsError:true}},now).certificate,"invalid");
const stale = inspect({...sample, redirect:{status:200},home:{...sample.home,until:"2027-01-21",body:"",headers:{}},
  security:{status:200,body:"Expires: 2027-01-06T00:00:00Z"}},now);
assert.equal(stale.certificate,"warning");
assert.equal(stale.disclosure,"critical");
assert.equal(stale.http,"redirect");
assert.equal(stale.calculator,"missing");
assert.equal(stale.hsts,"policy");
assert.equal(stale.reportOnly,"policy");
console.log("PASS normal → FAIL csp policy → repeat suppressed → RECOVERED csp ok, expiry and unknowns");
