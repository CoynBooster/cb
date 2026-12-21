import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const root = new URL("../artifacts/coyn-booster/", import.meta.url);
test("social cards name current brand and an absolute publicly served raster image", () => {
  const head=readFileSync(new URL("src/routes/__root.tsx",root),"utf8");
  assert.ok(head.includes('property: "og:image", content: "https://www.coynbooster.site/coyn-booster-social-v1.png"'));
  assert.ok(head.includes('name: "twitter:image", content: "https://www.coynbooster.site/coyn-booster-social-v1.png"'));
  assert.ok(head.includes('property: "og:title", content: "Coyn Booster"'));
  const image=readFileSync(new URL("public/coyn-booster-social-v1.png",root));
  assert.equal(image.subarray(1,4).toString(),"PNG");
  assert.equal(image.readUInt32BE(16),1200);assert.equal(image.readUInt32BE(20),630);
  for(const asset of ["robots.txt","sitemap.xml"]) assert.ok(!readFileSync(new URL(`public/${asset}`,root),"utf8").includes("eazyxpro.com"));
});
