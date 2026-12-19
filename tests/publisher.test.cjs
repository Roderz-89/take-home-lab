// Check the static files that ship, including new guides, error pages and assets.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const base = "https://takehomelab.co.uk/";
const logo = "/brand/tab-six-media.png";
const bytes = fs.readFileSync(path.join(root, logo));
const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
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
let count = 0;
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
    assert.equal((foot.match(/Tab Six Media/g) || []).length, 1, file);
    assert.ok(foot.includes('href="/about">Part of <img src="' + logo +
      '" alt="Tab Six Media" width="' + width + '" height="' + height + '"'), file);
    assert.equal(foot.split('href="/about#chris">Editor — Chris</a>').length, 2, file);
    assert.doesNotMatch(s, /editorial team|independent check|the checker|by hand|same person never/i);
    if (d.name === "404.html") continue;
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
