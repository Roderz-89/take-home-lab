const assert = require("node:assert/strict");
const host = "http://127.0.0.1:8790";
// Local integration fixture for Google's callback queue and privacy choices.
// No request reaches Google and no real consent string is read or written.
const fixture = `(() => {
 const fc=window.googlefc=window.googlefc||{};
 const show=()=>{
  if(document.querySelector('#mock-cmp'))return;
  const dlg=document.createElement('dialog');dlg.id='mock-cmp';
  for(const choice of ['accept','refuse','withdraw']){
   const button=document.createElement('button');button.textContent=choice;
   button.onclick=()=>{localStorage.setItem('mock-choice',choice);dlg.remove();slots(choice)};
   dlg.append(button);
  }
  document.body.append(dlg);dlg.showModal();
 };
 function slots(choice){
  document.querySelectorAll('ins.adsbygoogle').forEach(n=>n.setAttribute('data-ad-status',choice==='accept'?'filled':'unfilled'));
 }
 fc.showRevocationMessage=show;
 for(const task of fc.callbackQueue||[])task.CONSENT_API_READY?.();
 const old=localStorage.getItem('mock-choice');
 if(!old)show();else slots(old);
})()`;
(async () => {
  const b = await require("playwright").chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    for (const choice of ["accept", "refuse"]) {
      const p = await b.newPage({
        locale: "en-GB",
        timezoneId: "Europe/London",
        viewport: { width: 390, height: 844 },
      });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      let failed = false,
        loads = 0;
      p.setDefaultTimeout(7200);
      await p.route("**/*", (r) => {
        const url = r.request().url();
        if (new URL(url).origin === host) return r.continue();
        if (url.includes("adsbygoogle.js")) {
          loads++;
          return failed ? r.abort() : r.fulfill({ body: fixture, contentType: "application/javascript" });
        }
        return r.abort();
      });
      const dialog = p.locator("#mock-cmp");
      const ads = async (filled) => {
        const statuses = await p
          .locator("[data-thl-ad]")
          .evaluateAll((nodes) =>
            nodes.map((n) => [n.getBoundingClientRect().height, n.querySelectorAll(".ad-label").length]),
          );
        assert.ok(statuses.length > 0);
        for (const [h, l] of statuses) {
          assert.equal(h > 0, filled);
          assert.equal(l, filled ? 1 : 0);
        }
      };
      await p.goto(host);
      await ads(false);
      await dialog.getByText(choice).click();
      await ads(choice === "accept");
      await p.reload();
      assert.equal(await dialog.count(), 0);
      await ads(choice === "accept");
      await p.goto(host + "/guides/bonus");
      assert.equal(await dialog.count(), 0);
      await ads(choice === "accept");
      const prefs = p.locator("footer [data-thl-privacy]");
      await prefs.click();
      await dialog.getByText("accept").click();
      await ads(true);
      await p.click("[data-preset]");
      assert.ok(
        await p.evaluate(() => {
          const n = document.querySelector("[data-thl-ad]");
          return (
            n.getBoundingClientRect().top -
              document.querySelector("#print-checklist").getBoundingClientRect().bottom >=
            24
          );
        }),
      );
      await prefs.click();
      await dialog.getByText("withdraw").click();
      await ads(false);
      const num = loads;
      await p.goto(host + "/about");
      assert.equal(loads, num);
      await prefs.click();
      await dialog.waitFor();
      assert.equal(p.url(), host + "/");
      await dialog.getByText("refuse").click();
      await p.reload();
      assert.equal(await dialog.count(), 0);
      await ads(false);
      // A callable API can return without showing a message in this region.
      await p.evaluate(() => { window.googlefc.showRevocationMessage = () => {}; });
      await prefs.click();
      await prefs.click();
      const help = p.locator("#privacy-help");
      assert.equal(await help.count(), 1);
      assert.equal(await help.getAttribute("role"), "status");
      assert.equal(await help.locator("a").getAttribute("href"), "/cookies#choices");
      assert.equal(await dialog.count(), 0);
      assert.equal(await p.evaluate(() => localStorage.getItem("mock-choice")), "refuse");
      assert.equal(await p.locator("script[data-thl-adsense]").count(), 0);
      await help.locator("a").click();
      assert.equal(p.url(), host + "/cookies#choices");
      assert.ok(await p.isVisible("#choices"));
      await p.goto(host);
      failed = true;
      await p.reload();
      await ads(false);
      await prefs.click();
      await p.locator("#privacy-status").waitFor();
      assert.match(await p.textContent("#privacy-status"), /No change was confirmed/);
      assert.ok(await p.isVisible("#out-annual"));
      assert.deepEqual(errors, []);
      await p.close();
      console.log(
        "PASS Google interface fixture en-GB",
        choice,
        "reload, navigate, change, filled label and spacing, withdrawal, no-slot return, reload, silent API, cookie guidance, blocked loader",
      );
    }
  } finally {
    await b.close();
  }
})();
