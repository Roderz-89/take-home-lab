const assert = require("node:assert/strict");
(async () => {
  const host = "http://127.0.0.1:8790";
  const b = await require("playwright").chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 920 }, locale: "en-GB" });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/*", (r) => (new URL(r.request().url()).origin === host ? r.continue() : r.abort()));
    for (const slug of [
      "/",
      "/guides/pay-rise",
      "/guides/bonus",
      "/guides/salary-sacrifice",
      "/guides/salary-table",
      "/about",
    ]) {
      await p.goto(host + slug);
      if (slug === "/") await p.click('[data-thl-act="deny"]');
      await p.evaluate(() => (document.documentElement.style.zoom = "200%"));
      if (await p.locator("[data-preset]").count()) {
        await p.click("[data-preset]");
        await p.click("#comparison summary");
      }
      const width = await p.evaluate(async () => {
        await document.fonts.ready;
        return [document.documentElement.scrollWidth, innerWidth];
      });
      assert.ok(width[0] <= width[1] + 1, slug + " horizontal overflow at 200%");
      console.log(slug, "200% CSS zoom", width);
    }
    await p.goto(host + "/guides/salary-table");
    await p.fill("#st-find", "35001");
    assert.ok((await p.textContent("#st-msg")).includes("£35,000"));
    await p.fill("#st-find", "");
    assert.equal(await p.locator(".is-hit").count(), 0);
    await p.goto(host + "/");
    await p.focus("#pensionType");
    // Native macOS selects can open the menu on ArrowDown. Use type-ahead.
    await p.keyboard.press("n");
    assert.equal(await p.inputValue("#pensionType"), "netpay");
    await p.keyboard.press("Tab");
    assert.equal(await p.evaluate(() => document.activeElement.id), "pensionPct");
    await p.fill("#pensionPct", "50");
    await p.click("button[type=submit]");
    assert.equal(await p.evaluate(() => document.activeElement.id), "pensionPct");
    await p.fill("#pensionPct", "5");
    await p.click("button[type=submit]");
    assert.equal(await p.evaluate(() => document.activeElement.id), "result");
    assert.equal(await p.textContent("#out-monthly"), "£2,276.63");
    for (const year of ["2025/26", "2026/27"]) {
      await p.selectOption("#taxYear", year);
      await p.selectOption("#region", "scotland");
      await p.fill("#taxCode", "C1257L");
      assert.equal(await p.textContent("#out-annual"), "£27,319.60");
      await p.selectOption("#region", "ruk");
      await p.fill("#taxCode", "S1257L");
      assert.ok((await p.textContent("#code-note")).includes("Scottish"));
      await p.fill("#taxCode", "1257L M1");
      assert.ok((await p.textContent("#code-note")).includes("Emergency"));
      await p.fill("#taxCode", "invalid");
      assert.ok((await p.textContent("#code-note")).includes("Showing 1257L instead"));
    }
    console.log(
      "PASS nearest salary/clear, Tab order, submit focus and both years with S/C, emergency, invalid warning",
    );
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
