// Check the static files that ship, including new guides, error pages and assets.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const base = "https://takehomelab.co.uk/";
const logo = "/brand/tab-six-media.png";
const bytes = fs.readFileSync(path.join(root, logo));
const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
const preview = "brand/og-takehomelab.png";
const socialImage = fs.readFileSync(path.join(root, preview));
assert.ok(width > 0 && height > 0 && fs.existsSync(path.join(root, "brand/tab-six-mark.png")));
const oldName = ["rod", "way"].join("");
function normalise(s) {
  for (let i = 0; i < 3; i++) {
    s = s.replace(/%([a-f\d]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/&#(x[\da-f]+|\d+);?/gi, (_, x) => String.fromCharCode(
        /^x/i.test(x) ? parseInt(x.slice(1), 16) : Number(x)))
      .replace(/\\(?:u([a-f\d]{4})|x([a-f\d]{2}))/gi, (_, u, h) => String.fromCharCode(parseInt(u || h, 16)))
      .replace(/&(?:nbsp|amp|hyphen|ndash|mdash|lowbar|Tab|NewLine);/gi, "");
  }
  return s.normalize("NFKC").toLowerCase().replace(/[^a-z]/g, "");
}
let count = 0, commonFooter;
function walk(dir) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if ([".git", ".wrangler", "node_modules", "tests"].includes(d.name)) continue;
    const file = path.join(dir, d.name);
    if (d.isDirectory()) { walk(file); continue; }
    const s = fs.readFileSync(file, "utf8");
    assert.ok(!normalise(path.relative(root,file) + " " + s).includes(oldName), file);
    if (!d.name.endsWith(".html") || /^google[a-f0-9]+\.html$/.test(d.name)) continue;
    count++;
    const foot = s.match(/<footer\b[^>]*>([\s\S]+?)<\/footer>/)?.[1] || "";
    commonFooter ??= foot;
    assert.equal(foot, commonFooter, file + " has a different footer");
    assert.equal((foot.match(/alt="Tab Six Media"/g) || []).length, 1, file);
    assert.match(foot, /© \d{4} Tab Six Media · Take-Home Lab /, file);
    assert.ok(foot.includes('href="mailto:hello@takehomelab.co.uk"'), file);
    assert.ok(foot.includes('data-thl-privacy>Cookie settings</button>'), file);
    assert.ok(foot.includes('href="/about">Part of <img src="' + logo +
      '" alt="Tab Six Media" width="' + width + '" height="' + height + '"'), file);
    assert.doesNotMatch(foot, /Chris|#chris/, file);
    assert.doesNotMatch(s, /editorial team|independent check|the checker|by hand|same person never/i);
    assert.ok(s.includes('class="brand-mark" src="/brand/takehome-lab-mark.svg" alt="Take-Home Lab"'), file);
    if (file === path.join(root, "index.html"))
      assert.ok(s.includes('class="avatar" src="/brand/tab-six-mark.png" alt=""'), file);
    if (s.includes('data-preset=')) {
      const checklist = s.match(/<section id="payslip-checklist"[^>]*>([\s\S]*?)<\/section>/)?.[1];
      assert.ok(checklist?.includes("Take-Home Lab · Published by Tab Six Media · Editor — Chris"), file);
    }
    if (d.name === "404.html") continue;
    // The social card identifies the site. The organisation uses its own artwork.
    for (const [property, value] of Object.entries({
      site_name: "Take-Home Lab", image: base + preview,
      "image:width": socialImage.readUInt32BE(16), "image:height": socialImage.readUInt32BE(20),
      url: s.match(/<link rel="canonical" href="([^"]+)"/)?.[1],
      title: s.match(/<title>(.+?)<\/title>/)?.[1],
      description: s.match(/<meta name="description" content="([^"]+)"/)?.[1],
    })) {
      assert.ok(value && s.includes(`property="og:${property}" content="${value}"`), file + " og:" + property);
    }
    if (["about.html", "terms.html"].includes(d.name))
      assert.match(s, /Chris (?:runs|operates) [^<]*?under the trading name Tab Six Media/, file);
    if (d.name === "privacy.html") {
      const text = s.replace(/<[^>]+>/g, "");
      assert.match(text, /Chris, trading as Tab Six Media, is the data controller/, file);
      assert.ok(s.includes('href="/contact">contact Chris</a>'), file);
    }
    if (d.name === "terms.html")
      assert.match(s, /Chris owns the copyright in Take-Home Lab’s original content/, file);
    const graph = JSON.parse(s.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1])["@graph"];
    const one = type => {
      const items = graph.filter(x => x["@type"] === type);
      assert.equal(items.length, 1, file + " " + type);
      return items[0];
    };
    const org = one("Organization"), editor = one("Person"), site = one("WebSite");
    assert.equal(org.name, "Tab Six Media");
    assert.equal(org["@id"], base + "#org");
    assert.equal(site.name, "Take-Home Lab");
    assert.equal(site["@id"], base + "#site");
    assert.deepEqual(org.logo, { "@type":"ImageObject", url:base + logo.slice(1), width, height });
    assert.equal(editor.name, "Chris");
    assert.equal(editor.jobTitle, "Editor");
    assert.equal(editor.url, base + "about#chris");
    assert.equal(site.url, base);
    assert.ok(!editor.sameAs && !editor.worksFor && !editor.familyName, file);
    assert.equal(editor["@id"], base + "about#chris");
    assert.equal(org.founder["@id"], editor["@id"]);
    assert.ok(graph.some(x => ["Article", "WebPage", "WebApplication"].includes(x["@type"])), file);
    for (const work of graph.filter(x => ["Article","WebPage","WebSite","WebApplication","FAQPage"].includes(x["@type"]))) {
      assert.equal(work.publisher["@id"], org["@id"], file);
      assert.equal(work.editor["@id"], editor["@id"], file);
      assert.notEqual(work.author?.["@id"], editor["@id"]);
    }
    if (file.includes(path.sep + "guides" + path.sep) || d.name === "index.html")
      assert.ok(s.split("<footer>")[0].includes("Editor — Chris"), file);
    if (["about.html","editorial-policy.html"].includes(d.name)) {
      assert.ok(s.includes("Published by Tab Six Media") &&
        s.includes("Chris, founder of Tab Six Media and editor of Take-Home Lab"));
    }
  }
}
walk(root);
assert.ok(count >= 46);
console.log(count + " publisher, logo and editor checks passed");
