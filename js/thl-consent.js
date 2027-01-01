/* Take-Home Lab's local choice only permits Google's consent script.
 * Google maintains the separate TCF record. Never send calculator inputs. */
(function () {
  if (window.__thlConsentInit) return;
  window.__thlConsentInit = true;

  const KEY = "thl-consent";
  const VERSION = 4;
  const MAX_AGE = 365 * 86400000;
  const SRC = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7612291779397704";
  const gpc = () => navigator.globalPrivacyControl === true;
  let storageFailed = false;

  function saveConsent(ads) {
    const value = JSON.stringify({ v: VERSION, ads: ads && !gpc(), ts: new Date().toISOString() });
    try {
      localStorage.setItem(KEY, value);
      if (localStorage.getItem(KEY) === value) {
        storageFailed = false;
        return true;
      }
    } catch {}
    // A failed withdrawal must never fall back to a stale opt-in on this page.
    storageFailed = true;
    try { localStorage.removeItem(KEY); } catch {}
    return false;
  }

  function getConsent() {
    if (storageFailed) return null;
    try {
      const c = JSON.parse(localStorage.getItem(KEY));
      if (!c) return null;
      // Honour earlier refusals. Older opt-ins were for a different prompt.
      if ((c.v === 2 && c.choice === "essential") || (c.v === 3 && c.ads === false)) {
        return saveConsent(false) ? getConsent() : null;
      }
      if (c.v !== VERSION || typeof c.ads !== "boolean" || typeof c.ts !== "string") return null;
      const age = Date.now() - Date.parse(c.ts);
      return age >= 0 && age < MAX_AGE ? c : null;
    } catch { return null; }
  }

  let slots, loaded = false, reviewing = false, state = "idle", watchdog, expiry;
  function canLoad() {
    return slots.length > 0 && location.hostname === "takehomelab.co.uk" &&
      navigator.cookieEnabled !== false && !gpc() && getConsent()?.ads === true;
  }

  // Match LoanCalc Lab's Google vendor, purpose and publisher checks.
  function permitsAds(data) {
    const { vendor, purpose } = data;
    if (typeof data.tcString !== "string" || !data.tcString.trim() ||
        data.gdprApplies !== true || vendor?.consents?.[755] !== true) return false;
    return [1, 3, 4, 2, 7, 9, 10].every(id => {
      const restriction = data.publisher?.restrictions?.[id]?.[755];
      if (restriction !== undefined && restriction !== 1 && restriction !== 2) return false;
      const consent = purpose?.consents?.[id] === true;
      if ([1, 3, 4].includes(id) || restriction === 1) return restriction !== 2 && consent;
      const legitimate = vendor.legitimateInterests?.[755] === true &&
        purpose?.legitimateInterests?.[id] === true;
      return restriction === 2 ? legitimate : consent || legitimate;
    });
  }

  function setState(next) {
    clearTimeout(watchdog);
    if (next === "allowed" && !canLoad()) next = "blocked";
    const wasAllowed = state === "allowed";
    state = next;
    if (state === "waiting") watchdog = setTimeout(unavailable, 12000);
    if (loaded) window.adsbygoogle.pauseAdRequests = state === "allowed" ? 0 : 1;
    for (const { box, template } of slots) {
      box.hidden = state !== "allowed";
      if (wasAllowed && box.hidden) box.replaceChildren();
      if (!wasAllowed && !box.hidden) {
        const node = template.cloneNode(true);
        box.replaceChildren(node);
        labelSlot(node);
        try { window.adsbygoogle.push({}); } catch { box.hidden = true; }
      }
    }
    if (dialog?.open) updateStatus();
  }

  // Keep the existing slot IDs, showing a label only when an ad fills.
  function labelSlot(node) {
    const box = node.closest("[data-thl-ad]");
    function sync() {
      if (!box.contains(node)) return;
      let label = box.querySelector(".ad-label");
      if (node.getAttribute("data-ad-status") === "filled") {
        if (!label) {
          label = document.createElement("p");
          label.className = "ad-label";
          label.textContent = "Advertisement";
          box.prepend(label);
        }
      } else if (label) label.remove();
    }
    new MutationObserver(sync).observe(node, { attributes: true, attributeFilter: ["data-ad-status"] });
    sync();
  }

  function unavailable() {
    if (state !== "idle") setState("unavailable");
  }

  function onGoogleChoice(data, success) {
    if (state === "idle" || !canLoad()) return setState("idle");
    if (success !== true || !data || data.cmpStatus === "error") return unavailable();
    if (data.eventStatus === "cmpuishown") return setState("blocked");
    if (data.cmpStatus !== "loaded" || !["tcloaded", "useractioncomplete"].includes(data.eventStatus)) {
      return setState("waiting");
    }
    if (reviewing && data.eventStatus !== "useractioncomplete") return;
    reviewing = false;
    setState(permitsAds(data) ? "allowed" : "blocked");
  }

  function whenReady(action) {
    setState("waiting");
    try {
      window.googlefc.callbackQueue.push({ CONSENT_API_READY() {
        if (state === "idle" || !canLoad()) return;
        try { action(); } catch { unavailable(); }
      } });
    } catch { unavailable(); }
  }

  function loadGoogle() {
    if (loaded || !canLoad()) return;
    loaded = true;
    window.adsbygoogle ||= [];
    window.googlefc ||= {};
    window.googlefc.callbackQueue ||= [];
    whenReady(() => window.__tcfapi("addEventListener", 2, onGoogleChoice));
    const script = document.createElement("script");
    script.async = true;
    script.src = SRC;
    script.crossOrigin = "anonymous";
    script.onerror = unavailable;
    document.head.appendChild(script);
  }

  function syncConsent() {
    clearTimeout(expiry);
    if (gpc() && getConsent()?.ads !== false) saveConsent(false);
    const choice = getConsent();
    if (choice) {
      const remaining = Date.parse(choice.ts) + MAX_AGE - Date.now();
      expiry = setTimeout(syncConsent, Math.min(2147483647, Math.max(1, remaining)));
    }
    if (canLoad()) loadGoogle();
    else if (loaded) {
      setState("idle");
      // Discard a loaded third-party runtime when permission ends.
      if (!storageFailed) location.reload();
    }
  }

  function reviewGoogle() {
    if (!canLoad()) return;
    reviewing = true;
    dialog.close();
    whenReady(() => {
      if (state !== "waiting") return;
      window.googlefc.showRevocationMessage();
    });
    // A callable API may return without displaying a message.
    let help = document.getElementById("privacy-help");
    if (!help) {
      help = document.createElement("p");
      help.id = "privacy-help";
      help.className = "privacy-status";
      help.setAttribute("role", "status");
      help.innerHTML = 'If Google’s message does not appear, <a href="/cookies#choices">see how to manage cookies in your browser</a>.';
      document.querySelector("footer").before(help);
    }
    if (state === "unavailable") open();
  }

  function choose(ads) {
    const retry = loaded && state === "idle" && ads;
    if (!saveConsent(ads)) {
      setState("idle");
      toggle.setAttribute("aria-checked", "false");
      dialog.querySelector("[role=alert]").hidden = false;
      body.scrollTop = 0;
      return;
    }
    dialog.close();
    if (retry) location.reload();
    else syncConsent();
  }

  let dialog, body, toggle;
  function build() {
    dialog = document.createElement("dialog");
    dialog.className = "thl-cmp";
    dialog.id = "thl-cmp";
    dialog.setAttribute("data-consent-modal", "");
    dialog.setAttribute("aria-labelledby", "thl-cmp-title");
    dialog.innerHTML = `
      <div class="thl-cmp-body">
        <h2 id="thl-cmp-title"></h2>
        <div role="alert" hidden>
          <p>Your browser could not save this choice. Ads are paused on this page. Clear this site’s data in browser settings to remove any earlier choice.</p>
          <button type="button" class="thl-cmp-btn" data-thl-act="close">Continue without ads</button>
        </div>
        <p id="thl-cmp-gpc">Your browser has opted out. Google’s advertising script and adverts are off on this site. The calculator and guides remain available.</p>
        <div id="thl-cmp-main">
          <p>Take-Home Lab works without advertising. If you allow Google’s script, Google receives your IP address and browser information and can ask about device storage, including cookies, personalised ads and measurement. A saved Google choice may apply.</p>
          <p>We keep adverts paused until Google confirms permission. You can refuse here or in Google’s message and change your mind in <strong>Cookie settings</strong>. <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">How Google uses data</a></p>
        </div>
        <div id="thl-cmp-options">
          <p id="thl-cmp-optdesc">This switch lets Google’s script load on pages with ad spaces. It cannot give permission for personalised ads.</p>
          <p role="status"></p>
          <button type="button" class="thl-cmp-btn" data-thl-act="review">Review Google consent choices</button>
          <button type="button" class="thl-cmp-btn" data-thl-act="retry">Reload and retry Google</button>
          <div class="thl-cmp-options">
            <div class="thl-cmp-row">
              <div><strong>Strictly necessary</strong><p>Security cookies that Cloudflare may set, and your saved choice (thl-consent). Needed to run the site.</p></div>
              <span class="thl-cmp-always">Always on</span>
            </div>
            <div class="thl-cmp-row">
              <div><strong id="thl-cmp-ads-l">Google consent service</strong><p id="thl-cmp-ads-d">Off stops advertising here. It does not erase an existing Google choice.</p></div>
              <button type="button" role="switch" aria-checked="false" aria-labelledby="thl-cmp-ads-l" aria-describedby="thl-cmp-ads-d" class="thl-cmp-switch" data-thl-act="toggle"></button>
            </div>
          </div>
        </div>
        <p class="thl-cmp-note">You don’t need to consent to use the calculator. Your choices apply to this site only. More in our <a href="/privacy">privacy policy</a> and <a href="/cookies">cookie policy</a>.</p>
      </div>
      <div class="thl-cmp-actions">
        <button type="button" class="thl-cmp-btn" data-thl-act="options">Manage preferences</button>
        <button type="button" class="thl-cmp-btn thl-cmp-primary" data-thl-act="deny">Reject non-essential</button>
        <button type="button" class="thl-cmp-btn thl-cmp-primary" data-thl-act="consent">Allow Google’s script</button>
        <button type="button" class="thl-cmp-btn" data-thl-act="save">Save choices</button>
        <button type="button" class="thl-cmp-back" data-thl-act="back">Back</button>
        <button type="button" class="thl-cmp-btn thl-cmp-primary" data-thl-act="close">Done</button>
      </div>`;
    document.body.appendChild(dialog);
    body = dialog.querySelector(".thl-cmp-body");
    toggle = dialog.querySelector("[role=switch]");
    dialog.addEventListener("click", e => {
      switch (e.target.closest("button")?.dataset.thlAct) {
        case "consent": choose(true); break;
        case "deny": choose(false); break;
        case "save": choose(toggle.getAttribute("aria-checked") === "true"); break;
        case "toggle": toggle.setAttribute("aria-checked", toggle.getAttribute("aria-checked") !== "true"); break;
        case "options": showView("options"); break;
        case "back": showView("main"); break;
        case "review": reviewGoogle(); break;
        case "retry": location.reload(); break;
        case "close": dialog.close(); break;
      }
    });
    dialog.addEventListener("cancel", e => {
      if (dialog.dataset.view === "options") {
        e.preventDefault();
        showView("main");
      }
    });
    dialog.addEventListener("keydown", e => {
      if (e.key !== "Tab") return;
      const items = [...dialog.querySelectorAll("button, a[href]")].filter(el => el.getClientRects().length);
      const first = items[0], last = items.at(-1);
      if (e.shiftKey && [first, dialog].includes(document.activeElement)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
    new ResizeObserver(() => {
      document.documentElement.style.setProperty("--thl-consent-height", dialog.offsetHeight + "px");
    }).observe(dialog);
  }

  function updateStatus() {
    dialog.querySelector("[role=status]").textContent =
      !slots.length ? "This page is ad-free. To review Google’s choices, open Cookie settings on the home page." :
      navigator.cookieEnabled === false ? "Your browser has cookies disabled. Ads are off." :
      state === "waiting" ? "Waiting for Google. Ads are paused." :
      state === "unavailable" ? "Google’s choices are unavailable. Ads are paused. Reload to retry. Unsaved calculator edits will be lost." :
      state === "allowed" ? "Google has confirmed advertising permissions." :
      "Ads are off. Google has not confirmed permission.";
    dialog.querySelector("[data-thl-act=review]").hidden =
      state === "idle" || state === "waiting" || typeof window.googlefc?.showRevocationMessage !== "function";
    dialog.querySelector("[data-thl-act=retry]").hidden = state !== "unavailable";
  }

  function showView(view) {
    dialog.dataset.view = view;
    dialog.querySelector("h2").textContent = view === "gpc" ? "Global Privacy Control is on" :
      view === "main" ? "Allow Google’s consent service?" : "Manage preferences";
    for (const id of ["gpc", "main", "options"]) dialog.querySelector("#thl-cmp-" + id).hidden = view !== id;
    dialog.setAttribute("aria-describedby", "thl-cmp-" + (view === "options" ? "optdesc" : view));
    for (const button of dialog.querySelectorAll(".thl-cmp-actions button")) {
      const action = button.dataset.thlAct;
      button.hidden = view === "gpc" ? action !== "close" :
        view === "options" ? !["deny", "save", "back"].includes(action) :
        !["options", "deny", "consent"].includes(action);
    }
    updateStatus();
    body.scrollTop = 0;
    if (dialog.open) dialog.focus();
  }

  function open() {
    if (!dialog) build();
    const choice = getConsent();
    toggle.setAttribute("aria-checked", choice?.ads === true);
    dialog.querySelector("[role=alert]").hidden = !storageFailed;
    showView(gpc() ? "gpc" : choice ? "options" : "main");
    dialog.showModal();
    dialog.focus({ preventScroll: true });
    body.scrollTop = 0;
  }

  function init() {
    slots = [...document.querySelectorAll("[data-thl-ad] ins.adsbygoogle")].map(template => {
      const box = template.closest("[data-thl-ad]");
      template.remove();
      return { box, template };
    });
    window.thlPrivacyPreferences = open;
    for (const button of document.querySelectorAll("[data-thl-privacy]")) {
      button.setAttribute("aria-haspopup", "dialog");
      button.addEventListener("click", open);
    }
    window.addEventListener("storage", e => {
      if (e.key !== null && e.key !== KEY) return;
      if (dialog?.open && getConsent()) dialog.close();
      syncConsent();
    });
    window.addEventListener("pageshow", e => { if (e.persisted) syncConsent(); });
    syncConsent();
    const url = new URL(location.href);
    if (url.searchParams.has("privacy-preferences")) {
      url.searchParams.delete("privacy-preferences");
      history.replaceState(history.state, "", url);
      open();
    } else if (slots.length && !gpc() && !getConsent()) open();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
