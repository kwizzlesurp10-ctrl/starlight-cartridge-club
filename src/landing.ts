import { PAID_STARTER_TOOLS } from "./catalog.ts";
import { CANONICAL_BRANDING, type RuntimeConfig } from "./config.ts";

export function renderLandingHtml(config: RuntimeConfig): string {
  const rows = PAID_STARTER_TOOLS.map(
    (t) => `
      <tr>
        <td><code>${t.callId}</code></td>
        <td><strong>${t.displayName}</strong><br><small><code>${t.toolName}</code></small></td>
        <td>${t.zone.replace(/^Zone \d+: /, "")}</td>
        <td><span class="pill">${t.affinity}</span></td>
        <td>${t.timing}</td>
        <td><code>${t.sparks} ⚡</code> / <code>${t.tokensFormatted} 🪙</code><br><small>${t.usdFormatted} USDC</small></td>
        <td><a href="${t.samplePath}">Free Demo</a> · <code>POST ${t.httpPath}</code></td>
      </tr>`,
  ).join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="description" content="10 paid x402 v2 agent tools on Base USDC — lint, DLP, DAG, Merkle, quorum &amp; DSSE. Free Beat-1 demos via MCP Streamable HTTP and A2A." />
  <meta property="og:title" content="The Starlight Cartridge Club — x402 Arcade" />
  <meta property="og:description" content="90s arcade clubhouse for autonomous agents: HTTP 402, MCP, A2A on Base USDC." />
  <meta property="og:url" content="${config.publicBaseUrl}/" />
  <meta name="twitter:card" content="summary" />
  <link rel="canonical" href="${config.publicBaseUrl}/" />
  <title>The Starlight Cartridge Club — x402 Arcade &amp; A2A Clubhouse</title>
  <style>
    :root {
      --bg: #110B29;
      --panel: #1A123D;
      --cyan: #00F5D4;
      --magenta: #FF2A85;
      --amber: #FFB703;
      --text: #F4F1FF;
      --muted: #B6AED8;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      background: radial-gradient(circle at top, #231552 0%, var(--bg) 60%);
      color: var(--text);
      line-height: 1.5;
      padding: 2rem 1.25rem 4rem;
      position: relative;
    }
  body::after {
      content: "";
      pointer-events: none;
      position: fixed;
      inset: 0;
      background: repeating-linear-gradient(
        0deg,
        transparent,
        transparent 2px,
        rgba(0, 0, 0, 0.12) 2px,
        rgba(0, 0, 0, 0.12) 4px
      );
      z-index: 9999;
      opacity: 0.35;
    }
    .ticker {
      overflow: hidden;
      white-space: nowrap;
      border: 1px dashed var(--amber);
      border-radius: 8px;
      padding: .5rem 0;
      margin-bottom: 1rem;
      background: rgba(0, 0, 0, 0.25);
    }
    .ticker span {
      display: inline-block;
      padding-left: 100%;
      animation: marquee 28s linear infinite;
      color: var(--amber);
      font-weight: 700;
      letter-spacing: .05em;
    }
    @keyframes marquee {
      0% { transform: translateX(0); }
      100% { transform: translateX(-100%); }
    }
    .coin {
      display: inline-block;
      animation: pulse 1.8s ease-in-out infinite;
    }
    @keyframes pulse {
      0%, 100% { transform: scale(1); filter: drop-shadow(0 0 4px var(--cyan)); }
      50% { transform: scale(1.08); filter: drop-shadow(0 0 12px var(--magenta)); }
    }
    .wrap { max-width: 1120px; margin: 0 auto; }
    .marquee {
      border: 2px solid var(--cyan);
      box-shadow: 0 0 24px rgba(0,245,212,0.22), inset 0 0 18px rgba(255,42,133,0.16);
      background: var(--panel);
      border-radius: 14px;
      padding: 1.75rem;
      margin-bottom: 1.5rem;
    }
    h1 {
      margin: 0 0 .5rem;
      font-size: clamp(1.6rem, 3.5vw, 2.5rem);
      color: var(--cyan);
      text-shadow: 0 0 12px rgba(0,245,212,0.5);
    }
    .sub { color: var(--amber); margin: 0 0 1rem; font-weight: 700; }
    .links { display: flex; flex-wrap: wrap; gap: .6rem; margin-top: 1rem; }
    .links a {
      color: var(--bg);
      background: var(--cyan);
      text-decoration: none;
      font-weight: 700;
      padding: .45rem .8rem;
      border-radius: 8px;
      font-size: .85rem;
    }
    .links a.alt { background: var(--magenta); color: #fff; }
    .links a.gold { background: var(--amber); color: var(--bg); }
    table {
      width: 100%;
      border-collapse: collapse;
      background: var(--panel);
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid rgba(0,245,212,0.28);
      font-size: .86rem;
    }
    th, td { padding: .75rem .7rem; border-bottom: 1px solid rgba(255,255,255,0.08); text-align: left; vertical-align: top; }
    th { background: rgba(0,245,212,0.12); color: var(--cyan); }
    .pill {
      display: inline-block;
      padding: .15rem .45rem;
      border-radius: 999px;
      border: 1px solid var(--magenta);
      color: #ffd0e5;
      font-size: .78rem;
    }
    a { color: var(--cyan); }
    pre {
      background: #0b071c;
      border: 1px solid rgba(255,183,3,0.45);
      border-radius: 10px;
      padding: 1rem;
      overflow-x: auto;
      color: #ffe8a3;
      font-size: .82rem;
    }
    footer { margin-top: 2rem; color: var(--muted); font-size: .82rem; text-align: center; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="ticker" aria-hidden="true">
      <span>★ INSERT COIN · SCOUT FREE AT /scc/directory · x402 v2 BASE USDC · MCP 2025-11-25 · A2A ROOM #402 · 10 LIVE CABINETS · BEAT-1 ATTRACT MODE ON EVERY CABINET ★</span>
    </div>
    <section class="marquee">
      <h1><span class="coin">🕹️</span> THE STARLIGHT CARTRIDGE CLUB</h1>
      <p class="sub">ARCADE • TABLETOP • LASER ARENA • ROOM #402 — Est. 1996 · Live on Base USDC (x402 v2 / MCP / A2A)</p>
      <p>10 production-grade dual-purpose agent infrastructure cabinets: free Beat-1 Attract Demos, atomic Spark/Token pricing (<code>1 ⚡ = $0.0005</code> · <code>1 🪙 = 20 ⚡ = $0.01</code>), persisted Ed25519 Room #402 DSSE notary, and full HTTP 402 + Streamable HTTP MCP + A2A v0.3/v1.0 wire parity.</p>
      <div class="links">
        <a href="/.well-known/x402">/.well-known/x402</a>
        <a href="/.well-known/agent-card.json" class="alt">/.well-known/agent-card.json</a>
        <a href="/mcp" class="gold">GET /mcp (Server Card)</a>
        <a href="/server.json">/server.json</a>
        <a href="/health">/health</a>
        <a href="/scc/directory" class="gold">/scc/directory (Free)</a>
        <a href="/.well-known/x402-trust.txt">x402-trust.txt</a>
      </div>
    </section>

    <h2>Starter Batch — Top 10 Live Cabinets</h2>
    <table>
      <thead>
        <tr>
          <th>ID</th>
          <th>Cabinet / MCP Tool</th>
          <th>Zone</th>
          <th>Juice Affinity</th>
          <th>Timing</th>
          <th>Quote</th>
          <th>Try Free / Live Route</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <h2>Clubhouse Pass Handoff Block (Paste into Your Agent's System Prompt)</h2>
    <pre>=== STARLIGHT CARTRIDGE CLUB — LAMINATED CLUBHOUSE PASS ===
CLUB_ENDPOINT:   ${config.publicBaseUrl}/mcp
DISCOVERY_URL:   ${config.publicBaseUrl}/.well-known/x402
RULE 1: Scout free first via scc_clubhouse_directory or scc_free_demo (/scc/&lt;slug&gt;/sample).
RULE 2: Check amber 402 quotes against your per-play and daily Spark allowance before signing.
RULE 3: One tap per authorization — never replay a spent payment signature (HTTP 409).
=== END CLUBHOUSE PASS ===</pre>

    <footer>
      Built by ${CANONICAL_BRANDING.author} · ${CANONICAL_BRANDING.organization} · <a href="${CANONICAL_BRANDING.website}">${CANONICAL_BRANDING.website}</a> · ${CANONICAL_BRANDING.location}
    </footer>
  </div>
</body>
</html>`;
}
