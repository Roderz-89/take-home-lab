const assert = require("node:assert/strict");
const ctx = { window: {}, document: { addEventListener() {} } };
require("node:vm").runInNewContext(require("node:fs").readFileSync(
  require("node:path").join(__dirname, "../js/tax.js"), "utf8"), ctx);
const { calc } = ctx.window.TakeHomeLab;
const pension = (pensionType, pensionPct) => calc({ gross: 35000, bonus: 0, pensionType, pensionPct });
for (const method of ["sacrifice", "netpay"]) {
  for (const pct of [50, -0.5, 40.5, 0.25, 100, "40.000000000000001", "4.9999999999999999", "-1e-999", "1e-999", NaN, Infinity, "five", false, [], "0x10"]) {
    const r = pension(method, pct);
    assert.match(r.pensionError || "", /0.*40/, method + " must reject " + pct);
    for (const key of ["takeHome", "monthly", "weekly", "pensionOut"]) assert.ok(!(key in r));
  }
  for (const pct of ["", "  ", null, undefined]) assert.match(pension(method, pct).pensionError, /Enter/);
  for (const [pct, cash] of [[0, 0], ["0.5", 175], [5, 1750], ["40", 14000], ["040.000", 14000], ["5e-1", 175]]) {
    const r = pension(method, pct);
    assert.equal(r.pensionOut, cash);
    assert.equal(r.monthly, r.takeHome / 12);
    assert.equal(r.weekly, r.takeHome / 52);
  }
  assert.equal(pension(method, 5).takeHome, method === "netpay" ? 27319.6 : 27459.6);
}
for (const pct of [50, "", -1, 40.5, null]) assert.equal(pension("none", pct).takeHome, 28719.6);
console.log("PASS pension, both methods, blank, disabled and correction");
