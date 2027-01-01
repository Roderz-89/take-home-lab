const assert = require("node:assert/strict");
const fs = require("node:fs");
const read = path => fs.readFileSync(__dirname + "/../" + path, "utf8");
const site = "https://takehomelab.co.uk";
const sitemap = read("sitemap.xml");
const pages = new Map(), links = new Map();
assert.ok(read("robots.txt").includes("Sitemap: " + site + "/sitemap.xml"));
for (const [, url] of sitemap.matchAll(/<loc>(.*?)<\/loc>/g)) {
  const path = new URL(url).pathname;
  assert.equal(url, site + path);
  assert.ok(!pages.has(path));
  const html = read(path.slice(1) + (path.endsWith("/") ? "index.html" : ".html"));
  assert.deepEqual([...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(m => m[1]), [url]);
  assert.doesNotMatch(html, /<meta [^>]*noindex/i);
  pages.set(path, html);
  links.set(path, [...html.matchAll(/<a\s[^>]*?href="([^"]+)"/g)].map(m => new URL(m[1],url)).filter(u => u.origin === site));
}
const reached = new Set(["/"]);
let count = 0;
for (const path of reached) {
  for (const {pathname, hash} of links.get(path)) {
    count++;
    if (pathname === "/ads.txt") { assert.ok(read(pathname.slice(1))); continue; }
    assert.ok(pages.has(pathname), path + " → " + pathname);
    if (hash) assert.ok(pages.get(pathname).includes('id="' + hash.slice(1) + '"'), path + " → " + pathname + hash);
    reached.add(pathname);
  }
}
assert.deepEqual([...pages.keys()].filter(p => !reached.has(p)), []);
const plain = html => html.replace(/<[^>]+>/g, "").replaceAll("&amp;", "&").trim();
for (const path of ["/guides/bonus", "/guides/student-loan-plan-2"]) {
  const html = pages.get(path);
  const graph = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1])["@graph"];
  const type = name => graph.find(n => n["@type"] === name);
  const article = type("Article");
  assert.equal(article.headline, html.match(/<h1>(.*?)<\/h1>/)[1]);
  assert.equal(article.description, html.match(/<meta name="description" content="(.*?)"/)[1]);
  assert.equal(article.mainEntityOfPage, site + path);
  assert.equal(article.url, site + path);
  assert.equal(article.dateModified, html.match(/<time datetime="(.*?)"/)[1]);
  assert.ok(sitemap.includes(site + path + "</loc><lastmod>" + article.dateModified + "</lastmod>"));
  const trail = type("BreadcrumbList").itemListElement;
  assert.equal(trail.at(-1).name, article.headline);
  assert.deepEqual(trail.map(x => x.item), [site + "/", site + "/guides/", site + path]);
  const visible = [...html.matchAll(/<details><summary>(.*?)<\/summary><div class="faq-a"><p>(.*?)<\/p>/g)]
    .map(m => [plain(m[1]),plain(m[2])]);
  assert.deepEqual(type("FAQPage").mainEntity.map(q => [q.name,q.acceptedAnswer.text]), visible);
  assert.ok(links.get(path).some(u => u.href === site + "/#calculator"));
  assert.ok(links.get("/guides/").some(u => u.pathname === path));
}
assert.ok(links.get("/").some(u => u.pathname === "/guides/bonus"));
console.log("PASS", reached.size, "sitemap routes,", count, "internal links, fragments and guide schema");
