// Captures the latest MONTRA trades for the instant first paint.
// The page still goes live from the stream right after; this only seeds the feed.
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const API = "https://api.montramarkets.xyz";
const MONTRA = "0x063f7cc5339f92a5fd7baf3d22233044fda1f327";

const get = async (path) => {
  for (let i = 0; i < 3; i++) {
    try {
      const out = execFileSync("curl", ["-s", "--max-time", "25", API + path], { encoding: "utf8" });
      return JSON.parse(out);
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(path);
};

try {
  const card = await get(`/tokens/${MONTRA}`);
  const trades = await get(`/tokens/${MONTRA}/trades?limit=60`);
  writeFileSync(
    new URL("../seed.json", import.meta.url),
    JSON.stringify({ at: Date.now(), card, trades: trades.trades ?? [] }),
  );
  console.log("seed", (trades.trades ?? []).length, "trades");
} catch (e) {
  console.warn("seed skipped", String(e).slice(0, 120));
}
