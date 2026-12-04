// Runs the test token's mock-VM tests with contracts/picks' pinned toolchain (`npm ci` in contracts/picks first).
// as-pect loads its runtime from ./node_modules, so this links ./node_modules to picks' (a junction on Windows; ignored by git).
const { execFileSync } = require("child_process");
const fs = require("fs"), path = require("path");
const here = path.join(__dirname, ".."), mods = path.join(here, "..", "picks", "node_modules"), link = path.join(here, "node_modules");
if (!fs.existsSync(mods)) { console.error("run `npm ci` in contracts/picks first"); process.exit(1); }
if (!fs.existsSync(link)) fs.symlinkSync(mods, link, "junction");
execFileSync(process.execPath, [path.join(mods, "@as-pect", "cli", "bin", "asp.js"), "--config", "as-pect.config.js"], { cwd: here, stdio: "inherit" });
