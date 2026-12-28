// Repeatable benchmark runner: `node test/bench.mjs` (runs with --jitless by default to approximate QuickJS; pass --jit for V8 JIT).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const jit = process.argv.includes("--jit");
const esbuild = [join(here, "../node_modules/.bin/esbuild"), join(homedir(), ".config/ardia/plugins/cli/libexec/esbuild")].find(existsSync);
if (!esbuild) throw new Error("Run `npm ci` first.");

const room = mkdtempSync(join(tmpdir(), "sidekick-bench-"));
const outFile = join(room, "bench.mjs");

function run(cmd, args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: "inherit" });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

const hosts = ["process", "tabs", "storage", "fs", "clipboard", "shortcuts", "chrome", "cdp", "theme"].map(
  (part) => `--alias:ardia/${part}=${join(here, "bench-host.ts")}`,
);
hosts.push(`--alias:ardia/net=${join(here, "net.ts")}`, `--alias:ardia/secrets=${join(here, "secrets.ts")}`);

const buildCode = await run(esbuild, [
  join(here, "bench.ts"),
  "--bundle",
  "--platform=node",
  "--format=esm",
  "--jsx=automatic",
  "--jsx-import-source=ardia/ui",
  "--log-level=error",
  `--outfile=${outFile}`,
  ...hosts,
  `--alias:ardia/browser=${join(here, "browser.ts")}`,
  `--alias:ardia/widgets=${join(here, "wshim.ts")}`,
  `--alias:ardia/ui/jsx-runtime=${join(here, "uishim.ts")}`,
]);

if (buildCode !== 0) {
  rmSync(room, { recursive: true, force: true });
  process.exit(buildCode);
}

const cwd = join(room, "run");
mkdirSync(cwd, { recursive: true });
const flags = jit ? [] : ["--jitless"];
const runCode = await run(process.execPath, [...flags, outFile], {
  CHAT_CWD: cwd,
  TT: room,
  RT: join(here, "ardia-ui-runtime.js"),
});

rmSync(room, { recursive: true, force: true });
process.exit(runCode);
