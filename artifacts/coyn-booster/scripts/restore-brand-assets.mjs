import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = normalize(join(here, ".."));
const bundle = {};
const partsDir = join(here, "brand-assets");
for (const file of readdirSync(partsDir).filter((f) => f.endsWith(".json")).sort()) {
  const part = JSON.parse(readFileSync(join(partsDir, file), "utf8"));
  for (const [rel, b64] of Object.entries(part)) {
    bundle[rel] = [...(bundle[rel] ?? []), ...(Array.isArray(b64) ? b64 : [b64])];
  }
}

const aliases = {
  "artifacts/coyn-booster/public/apple-touch-icon-v2.png": "artifacts/coyn-booster/public/apple-touch-icon.png",
  "artifacts/coyn-booster/public/favicon-v2.ico": "artifacts/coyn-booster/public/favicon.ico",
};
for (const [destRel, srcRel] of Object.entries(aliases)) {
  if (!bundle[destRel] && bundle[srcRel]) bundle[destRel] = bundle[srcRel];
}

for (const [rel, b64] of Object.entries(bundle)) {
  const relInPkg = rel.replace(/^artifacts\/coyn-booster\//, "");
  if (!relInPkg.startsWith("public/")) throw new Error(`Unexpected brand asset path: ${rel}`);
  const dest = normalize(join(pkgRoot, relInPkg));
  if (!dest.startsWith(normalize(join(pkgRoot, "public")))) throw new Error(`Unsafe asset path: ${rel}`);
  const encoded = Array.isArray(b64) ? b64.join("") : b64;
  const bytes = Buffer.from(encoded, "base64");
  if (!existsSync(dest) || !readFileSync(dest).equals(bytes)) {
    writeFileSync(dest, bytes);
    console.log(`[brand-assets] restored ${relInPkg} (${bytes.length} bytes)`);
  }
}
