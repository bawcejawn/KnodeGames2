// Rebuilds web/vendor/walletconnect-sign-client-<version>.js from the exact npm version, in a temp folder (nothing is
// added to the repo's package.json). Usage: node tools/build-walletconnect.mjs [outfile]; it prints the sha384/sha256 so
// they can be compared with web/vendor/walletconnect-sign-client.manifest.json. Needs npm and network access.
import { execSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";

const VERSION = "2.26.1", ESBUILD = "0.28.2";
const dir = mkdtempSync(join(tmpdir(), "kwc-"));
const run = (c) => execSync(c, { cwd: dir, stdio: "inherit" });
writeFileSync(join(dir, "package.json"), "{\"name\":\"kwc\",\"private\":true}");
run(`npm install --ignore-scripts --no-audit --no-fund @walletconnect/sign-client@${VERSION} esbuild@${ESBUILD}`);
writeFileSync(join(dir, "entry.js"), 'import SignClient from "@walletconnect/sign-client";\nwindow.KWC = { SignClient };\n');
run(`npx esbuild entry.js --bundle --minify --format=iife --target=es2020 --legal-comments=none --define:process.env.NODE_ENV='"production"' --define:global=globalThis --outfile=out.js`);
const buf = readFileSync(join(dir, "out.js"));
console.log("sha384-" + createHash("sha384").update(buf).digest("base64"));
console.log("sha256 " + createHash("sha256").update(buf).digest("hex"));
if (process.argv[2]) copyFileSync(join(dir, "out.js"), process.argv[2]);
