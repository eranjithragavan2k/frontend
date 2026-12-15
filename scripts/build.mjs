import { spawnSync } from "node:child_process";
import process from "node:process";

const args = process.argv.slice(2).filter((arg) => arg !== "--no-lint");
const executable = process.platform === "win32" ? "npx.cmd" : "npx";
const result = spawnSync(executable, ["next", "build", ...args], {
  stdio: "inherit",
});

process.exit(result.status ?? 1);
