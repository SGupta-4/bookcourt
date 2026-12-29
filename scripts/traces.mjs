// Fails the build if a deployment would include readers' local saves.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const traces = readdirSync(".next", { recursive: true }).filter((file) =>
  file.endsWith(".nft.json"),
);
if (!traces.length) throw Error("No build traces found in .next");
const leaks = traces.filter((file) =>
  JSON.parse(readFileSync(join(".next", file), "utf8")).files.some((path) =>
    path.split(/[\\/]/).includes(".bookcourt"),
  ),
);
if (leaks.length)
  throw Error("Private saves would be deployed with:\n" + leaks.join("\n"));
console.log(`No private saves in ${traces.length} build traces`);
