#!/usr/bin/env node
/**
 * Quick production smoke checks (non-destructive GETs).
 * Usage: BASE_URL=https://starlight-cartridge-club.vercel.app node scripts/deploy-check.mjs
 */
const base = (process.env.BASE_URL || "https://starlight-cartridge-club.vercel.app").replace(
  /\/$/,
  "",
);

const paths = [
  "/health",
  "/.well-known/agent-quickstart.json",
  "/scc/spark-meter",
  "/scc/playbook",
];

let failed = 0;
for (const path of paths) {
  const url = `${base}${path}`;
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    console.log(res.ok ? "OK" : "FAIL", res.status, path);
    if (!res.ok) failed += 1;
  } catch (err) {
    console.log("FAIL", path, err instanceof Error ? err.message : String(err));
    failed += 1;
  }
}

if (failed) process.exit(1);