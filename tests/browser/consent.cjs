const assert = require("node:assert/strict");
const host = "https://takehomelab.co.uk";
const local = "http://127.0.0.1:8790";

// Serve the canonical host entirely from the local Worker. Simulate Google's
// callback queue and TCF signals. No real Google calls or consent records.
const fixture = `(() => {
  const fc = window.googlefc;
  const signal = (choice, eventStatus) => ({
    cmpStatus: "loaded", eventStatus, tcString: "fixture", gdprApplies: true,
    vendor: { consents: { 755: choice === "accept" } },
    purpose: { consents: { 1:true, 2:true, 3:true, 4:true, 7:true, 9:true, 10:true } }
  });
  const show = () => {
    const dlg = document.createElement("dialog");
    dlg.id = "mock-cmp";
    for (const choice of ["accept","refuse","withdraw"]) {
      const button = document.createElement("button");
      button.textContent = choice;
      button.onclick = () => {
        localStorage.setItem("mock-choice", choice);
        dlg.remove();
        window.sendSignal(signal(choice, "useractioncomplete"));
      };
      dlg.append(button);
    }
    document.body.append(dlg);
    dlg.showModal();
    window.sendSignal(signal("accept","cmpuishown"));
  };
  window.requests = 0;
  window.adsbygoogle.push = () => {
    if (window.adsbygoogle.pauseAdRequests !== 0) throw Error("ad while paused");
    window.requests++;
    document.querySelector('ins.adsbygoogle:not([data-ad-status])').setAttribute("data-ad-status", "filled");
  };
  window.__tcfapi = (action, version, callback) => {
    if (action !== "addEventListener" || version !== 2) throw Error("wrong API");
    window.sendSignal = data => callback(data, true);
    window.accepted = signal("accept", "tcloaded");
    const old = localStorage.getItem("mock-choice");
    if (!old) show();
    else window.sendSignal(signal(old, "tcloaded"));
  };
  fc.showRevocationMessage = show;
  const pending = fc.callbackQueue;
  fc.callbackQueue = { push: task => task.CONSENT_API_READY() };
  for (const task of pending) fc.callbackQueue.push(task);
})()`;

(async () => {
  const browser = await require("playwright").chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const choice of ["accept", "refuse"]) {
      const p = await browser.newPage({
        locale: "en-GB", timezoneId: "Europe/London", reducedMotion: "reduce",
        viewport: { width: choice === "accept" ? 390 : 1280, height: 844 },
      });
      p.setDefaultTimeout(5000);
      const errors = [];
      p.on("pageerror", e => errors.push(e.message));
      let failed = false, loads = 0;
      await p.route("**/*", async r => {
        const url = new URL(r.request().url());
        if (url.origin === host) {
          const response = await r.fetch({ url: local + url.pathname + url.search, maxRedirects: 0 });
          return r.fulfill({ response });
        }
        if (url.href === "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7612291779397704") {
          loads++;
          return failed ? r.abort() : r.fulfill({ body: fixture, contentType: "application/javascript" });
        }
        errors.push(url.href);
        return r.abort();
      });
      const popup = p.locator("#thl-cmp");
      const act = name => popup.locator('[data-thl-act="' + name + '"]').click();
      const prefs = p.locator("footer [data-thl-privacy]");
      const dialog = p.locator("#mock-cmp");
      const ads = async filled => {
        const statuses = await p.locator("[data-thl-ad]").evaluateAll(nodes =>
          nodes.map(n => [n.getBoundingClientRect().height, n.querySelectorAll(".ad-label").length]));
        assert.ok(statuses.length > 0);
        for (const [h, l] of statuses) {
          assert.equal(h > 0, filled);
          assert.equal(l, filled ? 1 : 0);
        }
      };
      await p.goto(host + "/about");
      assert.ok(!await popup.isVisible());
      await p.goto(host);
      assert.ok(await popup.isVisible());
      assert.equal(await p.evaluate(() => document.activeElement.id), "thl-cmp");
      await p.keyboard.press("Shift+Tab");
      assert.equal(await p.evaluate(() => document.activeElement.dataset.thlAct), "consent");
      await act("options");
      assert.equal(await popup.getByRole("switch").getAttribute("aria-checked"), "false");
      await p.keyboard.press("Escape");
      await p.waitForSelector('[data-view="main"]');
      await p.keyboard.press("Escape");
      await popup.waitFor({ state:"hidden" });
      assert.equal(await p.evaluate(() => localStorage.length), 0);
      await p.evaluate(() => localStorage.setItem("thl-consent", JSON.stringify({v:3, ads:true, ts:new Date().toISOString()})));
      await p.reload();
      await act("deny");
      await p.reload();
      assert.ok(!await popup.isVisible());
      await ads(false);
      await prefs.click();
      await act("toggle");
      assert.equal(loads, 0);
      if (choice === "refuse") {
        await act("back");
        await act("consent");
      } else await act("save");
      await dialog.waitFor();
      assert.equal(loads, 1);
      assert.equal(await p.evaluate(() => window.requests), 0);
      await dialog.getByText(choice).click();
      await ads(choice === "accept");
      await p.reload();
      assert.equal(await dialog.count(), 0);
      await ads(choice === "accept");
      await p.goto(host + "/guides/bonus");
      assert.equal(await dialog.count(), 0);
      await ads(choice === "accept");
      await prefs.click();
      await act("review");
      await dialog.getByText("accept").click();
      await ads(true);
      await p.click("[data-preset]");
      assert.ok(await p.evaluate(() => document.querySelector("[data-thl-ad]").getBoundingClientRect().top -
        document.querySelector("#print-checklist").getBoundingClientRect().bottom >= 24));
      await p.evaluate(() => window.sendSignal({ ...window.accepted, publisher:{ restrictions:{1:{755:0}} } }));
      await ads(false);
      await p.evaluate(() => window.sendSignal(window.accepted));
      await ads(true);
      await prefs.click();
      await act("review");
      await dialog.getByText("withdraw").click();
      await ads(false);
      const num = loads;
      await p.goto(host + "/about");
      await prefs.click();
      assert.equal(loads, num);
      assert.equal(p.url(), host + "/about");
      assert.match(await popup.innerText(), /page is ad-free/);
      await act("save");
      assert.ok(await prefs.evaluate(el => document.activeElement === el));
      await p.goto(host + "/?privacy-preferences");
      assert.equal(p.url(), host + "/");
      await p.evaluate(() => { window.googlefc.showRevocationMessage = () => {}; });
      await act("review");
      await p.evaluate(() => window.sendSignal(window.accepted));
      await ads(false);
      const help = p.locator("#privacy-help");
      assert.equal(await help.count(), 1);
      assert.equal(await help.getAttribute("role"), "status");
      assert.equal(await help.locator("a").getAttribute("href"), "/cookies#choices");
      assert.equal(await dialog.count(), 0);
      assert.equal(await p.evaluate(() => localStorage.getItem("mock-choice")), "withdraw");
      await help.locator("a").click();
      assert.equal(p.url(), host + "/cookies#choices");
      assert.ok(await p.isVisible("#choices"));
      failed = true;
      await p.goto(host);
      await ads(false);
      await prefs.click();
      assert.match(await popup.innerText(), /choices are unavailable/);
      assert.ok(await p.isVisible("#out-annual"));
      const before = loads;
      await Promise.all([p.waitForEvent("load"), act("deny")]);
      assert.equal(loads, before);
      assert.ok(!await popup.isVisible());
      await p.evaluate(() => localStorage.setItem("thl-consent", JSON.stringify({v:2, choice:"essential"})));
      await p.reload();
      assert.ok(!await popup.isVisible());
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("thl-consent")).ads), false);
      await p.evaluate(() => localStorage.setItem("thl-consent", JSON.stringify({v:4, ads:true, ts:"2000-01-01"})));
      await p.reload();
      assert.ok(await popup.isVisible());
      await p.evaluate(() => { Storage.prototype.setItem = () => { throw Error("blocked"); }; });
      await act("consent");
      assert.ok(await popup.getByRole("alert").isVisible());
      await popup.getByText("Continue without ads").click();
      await p.addInitScript(() => {
        Object.defineProperty(navigator, "globalPrivacyControl", { value:true });
        localStorage.setItem("thl-consent", JSON.stringify({v:4, ads:true, ts:new Date().toISOString()}));
      });
      await p.reload();
      assert.ok(!await popup.isVisible());
      await prefs.click();
      assert.ok(await popup.getByText("Global Privacy Control is on").isVisible());
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("thl-consent")).ads), false);
      assert.equal(loads, before);
      assert.deepEqual(errors, []);
      await p.close();
      console.log("PASS", choice, "local settings, Google fixture, reload, labels, withdrawal, blocked loader, storage, expiry and GPC");
    }
  } finally { await browser.close(); }
})();
