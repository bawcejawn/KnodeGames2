// TEST TOKEN build (test chain only; never uploaded to mainnet). Plain AssemblyScript compile of the hand-written
// entry points; no protoc or generator. Prints the sha256 the harness pins (tools/testchain-scenarios.ts).
// "--use abort=" as koinos-sdk-as-cli does: the Koinos VM provides only env.invoke_system_call, so a wasm that imports
// env.abort uploads fine but can never be called ("imported function env.abort is required", owner's run 6 Dec 2 AM).
const { execFileSync } = require("child_process");
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const here = path.join(__dirname, "..");
fs.mkdirSync(path.join(here, "build", "release"), { recursive: true });
// It borrows contracts/picks' pinned toolchain (run `npm ci` there first), so this test-only folder adds no lockfile.
const mods = path.join(here, "..", "picks", "node_modules");
const asc = path.join(mods, "assemblyscript", "bin", "asc.js");
execFileSync(process.execPath, [asc, "assembly/index.ts", "--config", "asconfig.json", "--target", "release", "--use", "abort=", "--path", mods], { cwd: here, stdio: "inherit" });
const wasm = fs.readFileSync(path.join(here, "build", "release", "contract.wasm"));
console.log(`testtoken sha256 ${crypto.createHash("sha256").update(wasm).digest("hex")}`);
