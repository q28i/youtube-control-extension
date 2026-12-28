import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const outputDirectory = path.resolve("out");
const manifestPath = path.join(outputDirectory, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

assert.equal(manifest.manifest_version, 3, "manifest must use MV3");
assert.deepEqual(manifest.permissions.sort(), ["downloads", "nativeMessaging", "scripting", "storage", "webRequest"]);
assert.deepEqual(manifest.host_permissions, ["https://*.youtube.com/*", "https://*.googlevideo.com/*"]);
assert.equal(
  manifest.content_security_policy.extension_pages,
  "script-src 'self'; object-src 'self'",
);

const requiredFiles = [
  manifest.action.default_popup,
  manifest.background.service_worker,
  ...manifest.content_scripts.flatMap((script) => [
    ...(script.js ?? []),
    ...(script.css ?? []),
  ]),
  ...manifest.web_accessible_resources.flatMap((resource) => resource.resources),
  ...Object.values(manifest.icons),
];

for (const relativePath of requiredFiles) {
  assert.ok(fs.existsSync(path.join(outputDirectory, relativePath)), `missing ${relativePath}`);
}

console.log(`Validated ${requiredFiles.length} YouTube extension manifest assets.`);
