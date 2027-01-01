const assert = require("node:assert/strict");
const host = "http://127.0.0.1:8790";
const money = (n) => Number(n.toFixed(5)).toLocaleString("en-GB", { style: "currency", currency: "GBP" });
const presets = {
  "pay-rise": [[30000, 0, "none", 0, 25119.6], [35000, 0, "none", 0, 28719.6], "+£300.00"],
  bonus: [[35000, 0, "none", 0, 28719.6], [35000, 5000, "none", 0, 32319.6], "+£3,600.00"],
  "salary-sacrifice": [[35000, 0, "sacrifice", 5, 27459.6], [35000, 0, "netpay", 5, 27319.6], "−£11.67"],
};
(async () => {
  const b = await require("playwright").chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    for (const width of [390, 1280, 320]) {
      const p = await b.newPage({
        locale: "en-GB",
        viewport: { width, height: 844 },
        reducedMotion: "reduce",
      });
      p.setDefaultTimeout(4200);
      const errors = [],
        requests = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.route("**/*", (r) => {
        requests.push(r.request().url() + " " + r.request().method() + " " + (r.request().postData() || ""));
        return new URL(r.request().url()).origin === host ? r.continue() : r.abort();
      });
      const L = (s) => p.locator(s),
        txt = (s) => L(s).textContent(),
        vis = (s) => L(s).isVisible();
      const fits = async () =>
        assert.ok(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          p.url() + " overflow " + width,
        );
      await p.goto(host + "/");
      await p.click('[data-thl-act="deny"]');
      await fits();
      const footer = L("footer");
      assert.equal(await footer.getByRole("link", { name: "Part of Tab Six Media", exact: true }).count(), 1);
      assert.equal(await footer.getByRole("button", { name: "Cookie settings" }).count(), 1);
      assert.equal(await footer.getByText("Editor — Chris").count(), 0);
      if (width < 860) {
        await p.focus("#menu-btn");
        await p.keyboard.press("Enter");
        assert.equal(await L("#menu-btn").getAttribute("aria-expanded"), "true");
        await p.keyboard.press("Escape");
        assert.equal(await L("#menu-btn").getAttribute("aria-expanded"), "false");
        assert.ok(await L("#menu-btn").evaluate(el => el === document.activeElement));
      }
      const pct = L("#pensionPct");
      assert.ok(await pct.isDisabled());
      for (const method of ["sacrifice", "netpay"]) {
        await p.selectOption("#pensionType", method);
        for (const n of ["0", "5", "40", "-0.5", "40.5", "50", "", "0.25", "40.000000000000001", "50", "5"]) {
          await pct.fill(n);
          await pct.press("Enter");
          const ok = ["0", "5", "40"].includes(n);
          assert.equal(await vis("#result"), ok, method + " " + n);
          assert.equal(p.url(), host + "/");
          if (!ok) {
            assert.equal(await pct.getAttribute("aria-invalid"), "true");
            assert.match(await txt("#pension-error"), /Enter.*0.*40/);
            for (const id of ["out-annual", "out-monthly", "out-weekly", "disc-code", "tax-parts", "cell-pa"])
              assert.equal(await txt("#" + id), "");
            assert.equal(await L("#bd-bar").getAttribute("aria-label"), null);
            assert.ok((await L("#pb-table td, .bd-pct").allTextContents()).every(v => !v));
            assert.equal(await txt("#sticky-monthly"), "");
            assert.equal(await vis("#sticky-result"), false);
            assert.ok(await pct.evaluate((e) => document.activeElement === e));
            await p.selectOption("#pensionType", method === "sacrifice" ? "netpay" : "sacrifice");
            assert.equal(await vis("#result"), false);
            await p.selectOption("#pensionType", method);
          } else {
            const pension = 350 * n,
              total = 28719.6 - pension * (method === "sacrifice" ? 0.72 : 0.8);
            assert.equal(await txt("#sticky-monthly"), money(total / 12) + " a month");
            assert.equal(await txt("#pension-error"), "");
            for (const [i, divisor] of [1, 12, 52].entries()) {
              assert.equal(await txt("#out-" + ["annual", "monthly", "weekly"][i]), money(total / divisor));
              assert.equal(
                await txt('#pb-table tr[data-k="keep"] td:nth-child(' + (i + 2) + ")"),
                money(total / divisor),
              );
              assert.equal(
                await txt('#pb-table tr[data-k="pen"] td:nth-child(' + (i + 2) + ")"),
                (pension ? "−" : "") + money(pension / divisor),
              );
            }
            if (width < 860) {
              await pct.evaluate((e) => e.scrollIntoView({ behavior: "instant", block: "center" }));
              await L("#sticky-result").waitFor({ state: "visible" });
              await fits();
            }
          }
        }
        await p.selectOption("#pensionType", method === "sacrifice" ? "netpay" : "sacrifice");
        assert.equal(await txt("#out-annual"), method === "sacrifice" ? "£27,319.60" : "£27,459.60");
        await pct.fill("50");
        await p.selectOption("#pensionType", "none");
        assert.ok(await pct.isDisabled());
        assert.equal(await txt("#pension-error"), "");
        assert.equal(await txt("#out-annual"), "£28,719.60");
      }
      await p.selectOption("#studentLoan", "plan2");
      await p.check("#pgl");
      assert.equal(await txt("#out-annual"), "£27,374.25");
      await p.selectOption("#taxYear", "2025/26");
      await p.fill("#taxCode", "S1234L");
      await p.fill("#gross", "36819.17");
      await p.click("#th-form [type=reset]");
      await p.waitForFunction(
        () => document.getElementById("out-annual").textContent === "£28,719.60",
        null,
        { timeout: 1800 },
      );
      assert.equal(await txt("#out-annual"), "£28,719.60");
      await p.click("[data-example=b]");
      assert.equal(await txt("#out-annual"), "£27,111.75");
      console.log(
        "PASS",
        width,
        "homepage methods, entry grid, Enter, invalid switch, off, recovery, two loans, reset and example",
      );
      for (const [slug, defs] of Object.entries(presets)) {
        const target = host + "/guides/" + slug;
        await p.goto(target);
        await fits();
        await p.focus("[data-preset]");
        await p.keyboard.press("Enter");
        await L(".compare-readout strong").waitFor();
        await fits();
        const expectedLabels = {
          "pay-rise": ["£30,000", "£35,000"],
          bonus: ["No bonus", "With bonus"],
          "salary-sacrifice": ["Salary sacrifice", "Net pay"],
        }[slug];
        const headerLabels = async () => (await L("#comparison thead th").allTextContents()).slice(1);
        const verify = async () => {
          assert.deepEqual(await headerLabels(), expectedLabels);
          const summary = await txt(".compare-readout");
          assert.ok(summary.startsWith(expectedLabels[1] + " compared with " + expectedLabels[0].toLowerCase()));
          assert.ok(summary.includes({
            "pay-rise": "£3,600.00 more a year",
            bonus: "A single payslip can differ",
            "salary-sacrifice": "£140.00 less a year",
          }[slug]));
          assert.equal(await txt(".compare-readout strong"), defs[2]);
          for (let i = 0; i < 2; i++) {
            const prefix = "#case-" + "AB"[i] + "-",
              values = defs[i];
            for (const [field, val] of Object.entries({
              gross: values[0],
              bonus: values[1],
              pensionType: values[2],
              pensionPct: values[3],
              taxYear: "2026/27",
              region: "ruk",
              taxCode: "1257L",
              studentLoan: "none",
            }))
              assert.equal(await L(prefix + field).inputValue(), String(val));
            assert.equal(await L(prefix + "pgl").isChecked(), false);
            for (const [name, d] of [
              ["takeHome", 1],
              ["monthly", 12],
              ["weekly", 52],
            ])
              assert.equal(
                await txt("[data-amount=" + name + "] td:nth-child(" + (i + 2) + ")"),
                money(values[4] / d),
              );
          }
        };
        await verify();
        await p.focus("#comparison summary");
        await p.keyboard.press("Enter");
        await fits();
        await p.fill("#case-A-gross", "36819.17");
        assert.deepEqual(await headerLabels(), ["Case A", "Case B"]);
        await p.selectOption("#case-B-pensionType", "netpay");
        await p.fill("#case-B-pensionPct", "40.000000000000001");
        assert.equal(await vis("#comparison table"), false);
        assert.equal(await L(".compare-readout strong").count(), 0);
        await p.fill("#case-B-pensionPct", "50");
        assert.equal(await vis("#comparison table"), false);
        assert.match(await txt("#note-B"), /0.*40/);
        await p.selectOption("#case-B-pensionType", "none");
        assert.ok(await vis("#comparison table"));
        await p.selectOption("#case-A-region", "scotland");
        await p.selectOption("#case-A-taxYear", "2025/26");
        await p.fill("#case-A-taxCode", "invalid");
        assert.equal(await vis("#comparison table"), false);
        await p.fill("#case-A-taxCode", "S1234L");
        await p.selectOption("#case-A-studentLoan", "plan2");
        await p.check("#case-A-pgl");
        await L("#case-A-taxCode").press("Enter");
        assert.ok(await vis("#comparison table"));
        assert.equal(p.url(), target);
        assert.ok(!(await vis("#case-A-taxCode")));
        await p.evaluate(() => {
          window.print = () => {
            window.touchedPrint = true;
          };
        });
        await p.click("#print-checklist");
        await p.emulateMedia({ media: "print" });
        assert.ok(
          await p.evaluate(() => window.touchedPrint && document.body.classList.contains("print-checklist")),
        );
        assert.ok(await vis("#payslip-checklist"));
        assert.equal(await vis("#comparison"), false);
        assert.ok(!/36819|36,819|1234L/.test(await L("body").innerText()));
        if (width === 1280 && process.env.THL_PRINT_DIR)
          await p.pdf({
            path: require("node:path").join(process.env.THL_PRINT_DIR, slug + "-check.pdf"),
            format: "A4",
          });
        await p.evaluate(() => dispatchEvent(new Event("afterprint")));
        await p.emulateMedia({ media: "screen" });
        await p.click(".reset-example");
        await verify();
        assert.deepEqual(await p.evaluate(() => [Object.keys(localStorage), sessionStorage.length]), [["thl-consent"], 0]);
        const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("thl-consent")));
        assert.deepEqual(saved, { v: 4, ads: false, ts: new Date(saved.ts).toISOString() });
        assert.equal(await p.evaluate(() => document.querySelectorAll("form [name]").length), 0);
        assert.ok(
          !(await p.evaluate(() =>
            [...document.links].some((a) =>
              /36819|1234L|pensionPct|[?&](salary|taxCode|gross)/i.test(a.href),
            ),
          )),
        );
        console.log(
          "PASS",
          width,
          slug,
          "two cases, settings, edit, errors, keyboard, checklist print, reset",
        );
      }
      assert.deepEqual(errors, []);
      assert.deepEqual(
        requests.filter((x) => /36819|1234L|gross=|taxcode=|pensionpct| POST /i.test(x)),
        [],
      );
      assert.deepEqual(
        [...new Set(requests.filter((x) => !x.startsWith(host)))],
        [],
      );
      console.log(
        "PASS",
        width,
        "no input in requests, links, storage or print, no third-party requests after refusal, no page errors",
      );
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
