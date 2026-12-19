const assert = require("node:assert/strict");
const ctx = { window: {}, document: { addEventListener() {} } };
require("node:vm").runInNewContext(require("node:fs").readFileSync(
  require("node:path").join(__dirname, "../js/tax.js"), "utf8"), ctx);
const { calc } = ctx.window.TakeHomeLab;
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, actual + " vs " + expected);
// HMRC rates and thresholds for employers, section "PAYE tax and Class 1 National Insurance".
for (const [taxYear, starter, basic, loans] of [
  ["2025/26", 15397, 27491, [26065, 28470, 32745, Infinity]],
  ["2026/27", 16537, 29526, [26900, 29385, 33795, 25000]]
]) {
  const run = (gross, opts = {}) => calc({ gross, taxYear, ...opts });
  near(run(125140).tax, 37700 * .20 + (125140 - 37700) * .40);
  for (const region of ["ruk", "scotland"]) {
    const at = gross => run(gross, { region });
    const delta = n => at(n + 1).tax - at(n).tax;
    near(run(125140, { region, taxCode: "0T" }).tax - run(125139, { region, taxCode: "0T" }).tax, region === "ruk" ? .40 : .45);
    near(delta(125140), region === "ruk" ? .45 : .48);
    near(at(100000).allowance, 12570);
    near(at(100002).allowance, 12569);
    near(at(125140).allowance, 0);
    for (const [bound, before, after] of region === "ruk"
      ? [[12570, 0, .20], [50270, .20, .40]]
      : [[12570, 0, .19], [starter, .19, .20], [basic, .20, .21], [43662, .21, .42], [75000, .42, .45]]) {
      near(delta(bound - 1), before);
      near(delta(bound), after);
    }
  }
  for (const [n, rate] of [[12569, 0], [12570, .08], [50269, .08], [50270, .02]]) {
    near(run(n + 1).ni - run(n).ni, rate);
  }
  ["plan1","plan2","plan4","plan5"].forEach((studentLoan, i) => {
    const n = Math.min(loans[i], 35000);
    const both = gross => run(gross, { studentLoan, pgl: true });
    near(both(n).studentLoanUG, 0);
    near(both(n + 1).studentLoanUG, loans[i] === Infinity ? 0 : .09);
    near(both(21000).studentLoanPG, 0);
    near(both(21001).studentLoanPG, .06);
  });
}
console.log("PASS tax, NI and loan boundaries for both years and regions");

const table = require("node:fs").readFileSync(require("node:path").join(__dirname, "../guides/salary-table.html"), "utf8");
const rows = [...table.matchAll(/<tr data-g="(\d+)">(.*?)<\/tr>/g)];
assert.ok(rows.length > 90);
for (const [, salary, row] of rows) {
  const gross = Number(salary);
  const r = calc({ gross }), scot = calc({ gross, region: "scotland" });
  const figures = [r.tax, r.ni, r.takeHome, r.monthly, r.weekly, scot.monthly];
  assert.deepEqual(row.match(/£[\d,.]+/g).slice(1), figures.map(ctx.window.TakeHomeLab.money), salary);
}
console.log(rows.length + " salary rows agree in both regions");
