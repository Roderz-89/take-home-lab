const assert = require("node:assert/strict");
const host = "http://127.0.0.1:8790";
const fs = require("node:fs");
const configured = fs.readFileSync(__dirname + "/../../_headers", "utf8").split("/*\n")[1].trim().split("\n");
(async () => {
  const browser = await require("playwright").chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const width of [1280, 390, 320]) {
      const touch = width < 800;
      const page = await browser.newPage({ viewport:{width, height:900}, hasTouch:touch, isMobile:touch,
        locale:"en-GB", reducedMotion:"reduce" });
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on("pageerror", e => errors.push(e.name));
      await page.route("**/*", r => new URL(r.request().url()).origin === host ? r.continue() : r.abort());
      const visit = async path => {
        const res = await page.goto(host + path);
        assert.equal(res.status(), 200);
        assert.equal(page.url(), host + path);
        for (const entry of configured) {
          const i = entry.indexOf(":");
          assert.equal(await res.headerValue(entry.slice(0,i).trim()), entry.slice(i+1).trim(), path);
        }
        assert.doesNotMatch(await res.headerValue("x-robots-tag") || "", /noindex/i);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), path);
      };
      const activate = async el => {
        if (touch) await el.tap();
        else { await el.focus(); await page.keyboard.press("Enter"); }
      };
      await visit("/guides/pay-rise-student-loan");
      await page.click('[data-thl-act="deny"]');
      await visit("/guides/student-loan-plan-2");
      await activate(page.locator('a[href="/guides/bonus#bonus-month"]'));
      await page.waitForURL(host + "/guides/bonus#bonus-month");
      const box = page.locator("#bonus-month");
      await box.waitFor();
      assert.equal(await box.locator("tbody tr").count(), 5);
      assert.ok(await box.locator("table").isVisible());
      await page.emulateMedia({ media:"print" });
      assert.ok(await box.isVisible());
      await page.emulateMedia({ media:"screen" });
      await visit("/guides/bonus");
      await activate(page.getByRole("link", { name:"annual take-home calculator", exact:true }));
      await page.waitForURL(host + "/#calculator");
      await page.locator("#gross").waitFor();
      assert.ok(await page.locator("#calculator").evaluate(el => el.getBoundingClientRect().top < innerHeight));
      for (const [id, value] of [["gross","24000"],["bonus","2000"]]) {
        const el = page.locator("#" + id);
        if (touch) { await el.tap(); await el.fill(value); }
        else { await el.focus(); await el.press("ControlOrMeta+a"); await page.keyboard.type(value); }
      }
      const plan = page.locator("#studentLoan");
      if (touch) { await plan.tap(); await plan.selectOption("plan2"); }
      else { await plan.focus(); await page.keyboard.type("Plan 2"); }
      assert.equal(await plan.inputValue(), "plan2");
      await activate(page.locator('#th-form button[type="submit"]'));
      assert.equal(await page.textContent("#out-annual"), "£22,239.60");
      assert.equal(await page.textContent('#pb-table tr[data-k="sl"] td'), "£0.00");
      await activate(page.locator('.hero-after a[href="/guides/bonus"]'));
      await page.waitForURL(host + "/guides/bonus");
      assert.deepEqual(errors, []);
      console.log("PASS", width, touch ? "touch" : "keyboard", "Plan 2 → payslip → calculator → guide");
      await page.close();
    }
  } finally { await browser.close(); }
})();
