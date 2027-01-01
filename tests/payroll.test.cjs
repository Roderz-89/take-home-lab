// Fixed December fixture only. All intermediate amounts use integer pence.
// PAYE specification v24 §§4.3–4.5, England, basic band only. HMRC SL3 2026/27.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const read = file => fs.readFileSync(__dirname + "/../" + file, "utf8");
const plan2 = gross => Math.floor(Math.max(0, gross - 244875) * 9 / 10000) * 100;
for (const [gross, loan] of [
  [244874, 0], [244875, 0], [244876, 0], [245986, 0], [245987, 100],
  [246000, 100], [291667, 4200], [399400, 13900], [400400, 13900], [400500, 14000],
]) assert.equal(plan2(gross), loan, "Plan 2 gross in pence " + gross);

const free = 2 * 41667 + Math.ceil((257 * 10 + 9) * 100 / 12);
const paye = (gross, month) => Math.floor((gross - month * free) / 100) * 20;
const earlier = paye(1600000, 8);
assert.equal(earlier, 152260);
function december(bonus) {
  const gross = 200000 + bonus;
  assert.ok(gross >= 104800 && gross <= 418900);
  const tax = paye(1600000 + gross, 9) - earlier;
  const ni = Math.round((gross - 104800) * 8 / 100);
  const loan = plan2(gross);
  return [gross, tax, ni, loan, gross - tax - ni - loan];
}
const normal = december(0), extra = december(200000);
assert.deepEqual(normal, [200000, 19040, 7616, 0, 173344]);
assert.deepEqual(extra, [400000, 59040, 23616, 13900, 303444]);
assert.equal(extra[4] - normal[4], 130100);
const html = read("guides/bonus.html");
const table = html.split('id="bonus-month"')[1].split("</table>")[0];
const printed = [...table.matchAll(/<td>(?:<strong>)?£([\d,.]+)/g)]
  .map(m => Number(m[1].replace(/[,.]/g, "")));
assert.deepEqual(printed, normal.flatMap((n, i) => [n, extra[i]]));
for (const phrase of ["£9,434.34", "£1,522.60", "£609.28", "£139.6125", "£1,301", "£1,440"])
  assert.ok(html.includes(phrase), phrase);
const ctx = { document: { addEventListener() {} } };
ctx.window = ctx;
vm.runInNewContext(read("js/tax.js"), ctx);
const calc = (gross, bonus, studentLoan = "plan2", region = "ruk") =>
  ctx.TakeHomeLab.calc({ gross, bonus, studentLoan, region, pensionType: "none", pensionPct: 0, taxCode: "1257L" });
assert.equal(calc(24000, 2000).studentLoanUG, 0);
assert.equal(calc(24000, 2000).takeHome - calc(24000, 0).takeHome, 1440);
assert.equal(calc(35000, 0).studentLoanUG.toFixed(2), "505.35");
const lookup = html.split('aria-label="Bonus lookup')[1].split("</tbody>")[0];
const lines = [...lookup.matchAll(/<tr><td>£(.*?)<\/tr>/g)];
assert.equal(lines.length, 6);
for (const [, row] of lines) {
  const [bonus, ...figures] = row.replaceAll(",", "").split(/<\/td><td>£/).map(x => parseFloat(x));
  for (const [i, [plan, region]] of [["none","ruk"], ["none","scotland"], ["plan2","ruk"]].entries()) {
    const net = b => calc(35000, b, plan, region).takeHome;
    assert.equal((net(bonus) - net(0)).toFixed(2), figures[i].toFixed(2));
  }
}
console.log("PASS monthly PAYE, NI, SL3 boundaries, visible payslips and annual comparisons");
