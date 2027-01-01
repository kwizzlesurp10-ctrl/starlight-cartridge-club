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
        <td><a class="free-play" href="${t.samplePath}">FREE PLAY</a> · <a class="quote-lane" href="/scc/quote-lane?tool_name=${encodeURIComponent(t.toolName)}">QUOTE</a> · <a class="pay-gate" href="/scc/pay-gate?tool_name=${encodeURIComponent(t.toolName)}">GATE</a> · <a class="replay-shield" href="/scc/replay-shield?tool_name=${encodeURIComponent(t.toolName)}">SHIELD</a> · <a class="tap-play" href="/scc/tap-play?tool_name=${encodeURIComponent(t.toolName)}">TAP</a> · <a class="prize-ticket" href="/scc/prize-ticket?tool_name=${encodeURIComponent(t.toolName)}">PRIZE</a> · <a class="bonus-stage" href="/scc/bonus-stage?tool_name=${encodeURIComponent(t.toolName)}">BONUS</a> · <a class="insert-continue" href="/scc/insert-continue?tool_name=${encodeURIComponent(t.toolName)}">CONTINUE</a> · <a class="score-chalk" href="/scc/score-chalk?tool_name=${encodeURIComponent(t.toolName)}">CHALK</a> · <a class="combo-flame" href="/scc/combo-flame?tool_name=${encodeURIComponent(t.toolName)}">FLAME</a> · <a class="credits-blitz" href="/scc/credits-blitz?tool_name=${encodeURIComponent(t.toolName)}">BLITZ</a> · <a class="marquee-march" href="/scc/marquee-march?tool_name=${encodeURIComponent(t.toolName)}">MARCH</a> · <a class="victory-lap" href="/scc/victory-lap?tool_name=${encodeURIComponent(t.toolName)}">LAP</a> · <a class="attract-mode" href="/scc/attract-mode?tool_name=${encodeURIComponent(t.toolName)}">ATTRACT</a> · <a class="player-one" href="/scc/player-one?tool_name=${encodeURIComponent(t.toolName)}">P1</a> · <a class="player-two" href="/scc/player-two?tool_name=${encodeURIComponent(t.toolName)}">P2</a> · <a class="tag-team" href="/scc/tag-team?tool_name=${encodeURIComponent(t.toolName)}">TAG</a> · <a class="team-clear" href="/scc/team-clear?tool_name=${encodeURIComponent(t.toolName)}">CLEAR</a> · <a class="split-quarter" href="/scc/split-quarter?tool_name=${encodeURIComponent(t.toolName)}">SPLIT</a> · <a class="sync-coin" href="/scc/sync-coin?tool_name=${encodeURIComponent(t.toolName)}">SYNC</a> · <a class="dual-prize" href="/scc/dual-prize?tool_name=${encodeURIComponent(t.toolName)}">PRIZE×2</a> · <a class="twin-encore" href="/scc/twin-encore?tool_name=${encodeURIComponent(t.toolName)}">ENCORE</a> · <a class="all-nighter" href="/scc/all-nighter?tool_name=${encodeURIComponent(t.toolName)}">NIGHT</a> · <a class="play-runway" href="/scc/play-runway?tool_name=${encodeURIComponent(t.toolName)}">RUNWAY</a> · <a class="coin-slot" href="/scc/coin-slot?tool_name=${encodeURIComponent(t.toolName)}">COIN SLOT</a> · <code>POST ${t.httpPath}</code></td>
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
      background:
        radial-gradient(circle at top, #231552 0%, var(--bg) 60%),
        repeating-linear-gradient(
          90deg,
          rgba(255, 42, 133, 0.03) 0,
          rgba(255, 42, 133, 0.03) 1px,
          transparent 1px,
          transparent 40px
        );
      color: var(--text);
      line-height: 1.5;
      padding: 2rem 1.25rem 4rem;
      position: relative;
      animation: crt-power-on 1.1s ease-out 1;
    }
    body::before {
      content: "";
      pointer-events: none;
      position: fixed;
      inset: 0;
      background-image:
        radial-gradient(1px 1px at 10% 20%, rgba(0, 245, 212, 0.55), transparent),
        radial-gradient(1px 1px at 30% 80%, rgba(255, 183, 3, 0.45), transparent),
        radial-gradient(1px 1px at 70% 35%, rgba(255, 42, 133, 0.5), transparent),
        radial-gradient(1px 1px at 88% 65%, rgba(0, 245, 212, 0.4), transparent);
      background-size: 100% 100%;
      opacity: 0.35;
      z-index: 0;
      animation: star-twinkle 6s ease-in-out infinite alternate;
    }
    @keyframes star-twinkle {
      0% { opacity: 0.22; }
      100% { opacity: 0.42; }
    }
    @keyframes crt-power-on {
      0% {
        filter: brightness(0) contrast(1.2);
        opacity: 0;
      }
      8% {
        filter: brightness(2.5) contrast(1.1);
        opacity: 1;
      }
      18% {
        filter: brightness(0.6);
      }
      28% {
        filter: brightness(1.35);
      }
      100% {
        filter: brightness(1);
        opacity: 1;
      }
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
    .ticker.paused span { animation-play-state: paused; }
    .ticker-ctrl {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: .5rem;
      margin-bottom: .35rem;
    }
    .ticker-ctrl button {
      font: inherit;
      font-size: .72rem;
      cursor: pointer;
      background: transparent;
      color: var(--amber);
      border: 1px solid var(--amber);
      border-radius: 6px;
      padding: .2rem .5rem;
    }
    @media (prefers-reduced-motion: reduce) {
      body { animation: none; }
      body::before { animation: none; opacity: 0.28; }
      .ticker span { animation: none; padding-left: 0; white-space: normal; }
      .coin { animation: none; }
      .press-start { animation: none; opacity: 1; }
      .high-score { animation: none; }
    }
    .coin {
      display: inline-block;
      animation: pulse 1.8s ease-in-out infinite;
    }
    @keyframes pulse {
      0%, 100% { transform: scale(1); filter: drop-shadow(0 0 4px var(--cyan)); }
      50% { transform: scale(1.08); filter: drop-shadow(0 0 12px var(--magenta)); }
    }
    .wrap { max-width: 1120px; margin: 0 auto; position: relative; z-index: 1; }
    .arcade-bezel {
      position: relative;
      padding: 1.25rem;
      margin-bottom: 1.5rem;
      border-radius: 18px;
      background:
        linear-gradient(145deg, #2a1f5c 0%, #150d33 45%, #1e1548 100%);
      border: 4px solid #3d2d7a;
      box-shadow:
        0 0 0 2px var(--cyan),
        0 12px 40px rgba(0, 0, 0, 0.55),
        inset 0 0 32px rgba(0, 245, 212, 0.08);
    }
    .arcade-bezel::before {
      content: "PLAYER 1";
      position: absolute;
      top: .65rem;
      left: 1.25rem;
      font-size: .65rem;
      letter-spacing: .25em;
      color: var(--magenta);
      text-shadow: 0 0 8px var(--magenta);
    }
    .press-start {
      display: inline-block;
      margin: .75rem 0 0;
      padding: .35rem .85rem;
      border: 2px solid var(--amber);
      border-radius: 6px;
      color: var(--amber);
      font-weight: 700;
      letter-spacing: .12em;
      text-transform: uppercase;
      animation: blink-start 1.2s step-end infinite;
      box-shadow: 0 0 12px rgba(255, 183, 3, 0.35);
    }
    @keyframes blink-start {
      0%, 55% { opacity: 1; }
      56%, 100% { opacity: 0.25; }
    }
    .welcome-tagline {
      margin: 0 0 .5rem;
      font-size: .8rem;
      color: var(--magenta);
      letter-spacing: .08em;
      text-transform: uppercase;
    }
    .marquee {
      border: 2px solid var(--cyan);
      box-shadow: 0 0 24px rgba(0,245,212,0.22), inset 0 0 18px rgba(255,42,133,0.16);
      background: var(--panel);
      border-radius: 14px;
      padding: 1.75rem;
      margin-bottom: 0;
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
      box-shadow:
        0 0 0 1px rgba(255, 42, 133, 0.25),
        0 12px 32px rgba(0, 0, 0, 0.35);
    }
    th, td { padding: .75rem .7rem; border-bottom: 1px solid rgba(255,255,255,0.08); text-align: left; vertical-align: top; }
    th { background: rgba(0,245,212,0.12); color: var(--cyan); }
    tbody tr {
      transition: background .2s ease, box-shadow .25s ease;
    }
    tbody tr:hover {
      background: rgba(0, 245, 212, 0.08);
      box-shadow: inset 0 0 24px rgba(0, 245, 212, 0.22), 0 0 12px rgba(255, 42, 133, 0.15);
      animation: phosphor-flicker .4s ease-out 1;
    }
    @keyframes phosphor-flicker {
      0% { filter: brightness(1.1); }
      40% { filter: brightness(1.35); }
      100% { filter: brightness(1); }
    }
    .status-chip {
      display: inline-flex;
      align-items: center;
      gap: .4rem;
      font-size: .78rem;
      padding: .25rem .55rem;
      border-radius: 999px;
      border: 1px solid var(--cyan);
      margin-bottom: .75rem;
      background: rgba(0,0,0,.35);
    }
    .status-chip .dot {
      width: .55rem;
      height: .55rem;
      border-radius: 50%;
      background: var(--muted);
      box-shadow: 0 0 6px var(--muted);
    }
    .status-chip.ok .dot { background: #3dff9a; box-shadow: 0 0 8px #3dff9a; }
    .status-chip.warn .dot { background: var(--amber); box-shadow: 0 0 8px var(--amber); }
    .status-chip.err .dot { background: var(--magenta); box-shadow: 0 0 8px var(--magenta); }
    .sfx-btn {
      margin-top: .5rem;
      background: transparent;
      border: 1px dashed var(--muted);
      color: var(--muted);
      font-size: .75rem;
      padding: .25rem .5rem;
      border-radius: 6px;
      cursor: pointer;
      font-family: inherit;
    }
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
    .high-score {
      margin: 1.5rem 0;
      padding: 1rem 1.25rem;
      border-radius: 12px;
      border: 1px solid rgba(255, 183, 3, 0.45);
      background: rgba(0, 0, 0, 0.28);
      font-size: .82rem;
      animation: score-glow 4s ease-in-out infinite;
    }
    @keyframes score-glow {
      0%, 100% { box-shadow: 0 0 0 rgba(255, 42, 133, 0); }
      50% { box-shadow: 0 0 24px rgba(0, 245, 212, 0.12); }
    }
    .high-score h2 {
      margin: 0 0 .6rem;
      font-size: 1rem;
      color: var(--amber);
      text-shadow: 0 0 10px rgba(255, 183, 3, 0.35);
    }
    .high-score ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .high-score li {
      padding: .35rem 0;
      border-bottom: 1px dashed rgba(255, 255, 255, 0.08);
      display: flex;
      flex-wrap: wrap;
      gap: .5rem;
      align-items: baseline;
    }
    .high-score .agg {
      margin-top: .65rem;
      color: var(--muted);
      font-size: .75rem;
    }
    .hot-cabs {
      margin-top: 1rem;
      padding-top: .75rem;
      border-top: 1px dashed rgba(0, 245, 212, 0.25);
    }
    .hot-cabs h3 {
      margin: 0 0 .5rem;
      font-size: .85rem;
      color: var(--cyan);
      letter-spacing: .04em;
    }
    .hot-bar {
      display: grid;
      grid-template-columns: 6rem 1fr 2rem;
      gap: .35rem .5rem;
      align-items: center;
      margin: .25rem 0;
      font-size: .72rem;
    }
    .hot-bar .track {
      height: 8px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.06);
      overflow: hidden;
      border: 1px solid rgba(0, 245, 212, 0.2);
    }
    .hot-bar .fill {
      height: 100%;
      background: linear-gradient(90deg, var(--magenta), var(--amber));
      box-shadow: 0 0 8px rgba(255, 42, 133, 0.45);
      transition: width .4s ease;
    }
    .coin-age {
      color: var(--cyan);
      font-size: .72rem;
      white-space: nowrap;
    }
    .coin-age.last {
      color: var(--amber);
      font-weight: 700;
    }
    #high-score-refresh {
      font-size: .72rem;
      color: var(--muted);
      margin: 0 0 .5rem;
    }
    .credit-meter {
      display: flex;
      flex-wrap: wrap;
      gap: .6rem;
      margin: .85rem 0 0;
      font-size: .72rem;
      letter-spacing: .06em;
    }
    .credit-meter span {
      padding: .25rem .55rem;
      border-radius: 6px;
      border: 1px solid rgba(0, 245, 212, 0.45);
      background: rgba(0, 0, 0, 0.35);
      color: var(--cyan);
      text-shadow: 0 0 6px rgba(0, 245, 212, 0.35);
    }
    .credit-meter span.gold {
      border-color: var(--amber);
      color: var(--amber);
      text-shadow: 0 0 8px rgba(255, 183, 3, 0.4);
    }
    a.free-play {
      display: inline-block;
      font-weight: 800;
      color: var(--bg) !important;
      background: linear-gradient(180deg, #ffe066, var(--amber));
      padding: .12rem .45rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .72rem;
      letter-spacing: .04em;
      box-shadow: 0 0 10px rgba(255, 183, 3, 0.45);
    }
    a.quote-lane {
      display: inline-block;
      font-weight: 700;
      color: var(--bg) !important;
      background: linear-gradient(180deg, #7ef0ff, var(--cyan));
      padding: .1rem .38rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .66rem;
      letter-spacing: .05em;
      box-shadow: 0 0 8px rgba(0, 245, 212, 0.4);
    }
    a.pay-gate {
      display: inline-block;
      font-weight: 800;
      color: var(--bg) !important;
      background: linear-gradient(180deg, #fff5c2, var(--amber));
      padding: .1rem .36rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .64rem;
      letter-spacing: .06em;
      box-shadow: 0 0 10px rgba(255, 183, 3, 0.55);
      animation: pay-gate-blink 3.2s ease-in-out infinite;
    }
    @keyframes pay-gate-blink {
      0%, 100% { filter: brightness(1); }
      50% { filter: brightness(1.15); }
    }
    a.tap-play {
      display: inline-block;
      font-weight: 900;
      color: var(--bg) !important;
      background: linear-gradient(180deg, #e8ff9a, #7cfc00);
      padding: .1rem .4rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .64rem;
      letter-spacing: .08em;
      box-shadow: 0 0 12px rgba(124, 252, 0, 0.55);
      animation: tap-play-glow 2s ease-in-out infinite;
    }
    @keyframes tap-play-glow {
      0%, 100% { box-shadow: 0 0 10px rgba(124, 252, 0, 0.45); transform: scale(1); }
      50% { box-shadow: 0 0 18px rgba(0, 245, 212, 0.65); transform: scale(1.03); }
    }
    a.prize-ticket {
      display: inline-block;
      font-weight: 800;
      color: #fff !important;
      background: repeating-linear-gradient(
        -45deg,
        var(--magenta),
        var(--magenta) 4px,
        #ff6eb4 4px,
        #ff6eb4 8px
      );
      padding: .1rem .38rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .62rem;
      letter-spacing: .07em;
      border: 1px solid rgba(255, 255, 255, 0.45);
      animation: prize-ticket-shimmer 2.8s ease-in-out infinite;
    }
    @keyframes prize-ticket-shimmer {
      0%, 100% { filter: brightness(1); }
      50% { filter: brightness(1.2); }
    }
    a.bonus-stage {
      display: inline-block;
      font-weight: 800;
      color: #1a0a00 !important;
      background: linear-gradient(90deg, var(--amber), #ffe566, var(--amber));
      padding: .1rem .38rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .62rem;
      letter-spacing: .08em;
      border: 1px solid rgba(255, 255, 255, 0.35);
      animation: bonus-stage-flash 1.8s ease-in-out infinite;
    }
    @keyframes bonus-stage-flash {
      0%, 100% { box-shadow: 0 0 10px rgba(255, 183, 3, 0.55); transform: scale(1); }
      50% { box-shadow: 0 0 20px rgba(255, 42, 133, 0.65); transform: scale(1.04); }
    }
    a.replay-shield {
      display: inline-block;
      font-weight: 800;
      color: #e8f4ff !important;
      background: linear-gradient(135deg, #1a237e, #3949ab);
      padding: .1rem .35rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .58rem;
      letter-spacing: .08em;
      border: 1px solid rgba(121, 134, 203, 0.75);
      animation: replay-shield-flicker 2.2s ease-in-out infinite;
    }
    @keyframes replay-shield-flicker {
      0%, 100% { box-shadow: 0 0 10px rgba(121, 134, 203, 0.55); }
      50% { box-shadow: 0 0 18px rgba(0, 245, 212, 0.65); }
    }
    a.score-chalk {
      display: inline-block;
      font-weight: 800;
      color: #001018 !important;
      background: linear-gradient(135deg, #84ffff, #00b8d4);
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .08em;
      border: 1px dashed rgba(255, 255, 255, 0.45);
      animation: score-chalk-scribble 2.4s ease-in-out infinite;
    }
    @keyframes score-chalk-scribble {
      0%, 100% { box-shadow: 0 0 8px rgba(0, 184, 212, 0.5); transform: rotate(-1deg); }
      50% { box-shadow: 0 0 16px rgba(132, 255, 255, 0.65); transform: rotate(1deg); }
    }
    a.combo-flame {
      display: inline-block;
      font-weight: 800;
      color: #1a0500 !important;
      background: linear-gradient(135deg, #ff9100, #ff3d00);
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .08em;
      border: 1px solid rgba(255, 213, 79, 0.65);
      animation: combo-flame-flicker 1.8s ease-in-out infinite;
    }
    @keyframes combo-flame-flicker {
      0%, 100% { box-shadow: 0 0 10px rgba(255, 61, 0, 0.55); filter: brightness(1); }
      50% { box-shadow: 0 0 20px rgba(255, 183, 3, 0.75); filter: brightness(1.12); }
    }
    a.credits-blitz {
      display: inline-block;
      font-weight: 800;
      color: #fff5ff !important;
      background: linear-gradient(135deg, #f72585, #7209b7);
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .08em;
      border: 1px solid rgba(247, 37, 133, 0.55);
      animation: credits-blitz-pulse 2.2s ease-in-out infinite;
    }
    @keyframes credits-blitz-pulse {
      0%, 100% { box-shadow: 0 0 8px rgba(247, 37, 133, 0.45); transform: scale(1); }
      50% { box-shadow: 0 0 16px rgba(114, 9, 183, 0.7); transform: scale(1.04); }
    }
    a.marquee-march {
      display: inline-block;
      font-weight: 800;
      color: #1a1200 !important;
      background: linear-gradient(90deg, #ffd60a, #ff9e00, #ffd60a);
      background-size: 200% 100%;
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .08em;
      border: 1px solid rgba(255, 214, 10, 0.7);
      animation: marquee-march-scroll 2.5s linear infinite;
    }
    @keyframes marquee-march-scroll {
      0% { background-position: 0% 50%; box-shadow: 0 0 8px rgba(255, 183, 3, 0.45); }
      100% { background-position: 200% 50%; box-shadow: 0 0 14px rgba(255, 158, 0, 0.65); }
    }
    a.victory-lap {
      display: inline-block;
      font-weight: 800;
      color: #e8fff9 !important;
      background: repeating-linear-gradient(
        -45deg,
        #00b4d8,
        #00b4d8 4px,
        #0077b6 4px,
        #0077b6 8px
      );
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .1em;
      border: 1px solid rgba(0, 245, 212, 0.65);
      animation: victory-lap-shimmer 2s ease-in-out infinite;
    }
    @keyframes victory-lap-shimmer {
      0%, 100% { box-shadow: 0 0 10px rgba(0, 245, 212, 0.5); filter: brightness(1); }
      50% { box-shadow: 0 0 18px rgba(0, 180, 216, 0.85); filter: brightness(1.15); }
    }
    a.attract-mode {
      display: inline-block;
      font-weight: 800;
      color: #1a0014 !important;
      background: linear-gradient(90deg, #ff2a85, #ff9e00, #ff2a85);
      background-size: 200% 100%;
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .11em;
      border: 1px solid rgba(255, 42, 133, 0.85);
      animation: attract-mode-pulse 2.2s ease-in-out infinite;
    }
    @keyframes attract-mode-pulse {
      0%, 100% { background-position: 0% 50%; box-shadow: 0 0 10px rgba(255, 42, 133, 0.55); }
      50% { background-position: 100% 50%; box-shadow: 0 0 20px rgba(255, 158, 0, 0.75); }
    }
    a.player-one {
      display: inline-block;
      font-weight: 800;
      color: #001a0d !important;
      background: linear-gradient(180deg, #7cffb8, #00e676);
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .12em;
      border: 1px solid rgba(0, 230, 118, 0.75);
      animation: player-one-blink 1.8s ease-in-out infinite;
    }
    @keyframes player-one-blink {
      0%, 100% { box-shadow: 0 0 8px rgba(0, 230, 118, 0.55); }
      50% { box-shadow: 0 0 18px rgba(124, 255, 184, 0.9); }
    }
    .player-one-marquee {
      margin-top: .55rem;
      padding: .45rem .65rem;
      border: 1px dashed rgba(0, 230, 118, 0.45);
      border-radius: 6px;
      font-size: .72rem;
      letter-spacing: .06em;
      color: #7cffb8;
      background: rgba(0, 26, 13, 0.55);
      max-width: 42rem;
    }
    .player-one-marquee a { color: #39ff8a !important; font-weight: 700; }
    a.player-two {
      display: inline-block;
      font-weight: 800;
      color: #f3e8ff !important;
      background: linear-gradient(180deg, #b388ff, #7c4dff);
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .12em;
      border: 1px solid rgba(179, 136, 255, 0.75);
      animation: player-two-glow 2s ease-in-out infinite;
    }
    @keyframes player-two-glow {
      0%, 100% { box-shadow: 0 0 8px rgba(124, 77, 255, 0.55); }
      50% { box-shadow: 0 0 18px rgba(179, 136, 255, 0.9); }
    }
    a.tag-team {
      display: inline-block;
      font-weight: 800;
      color: #1a1400 !important;
      background: linear-gradient(90deg, #ffd54f, #ffb703, #ffd54f);
      background-size: 200% 100%;
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .1em;
      border: 1px solid rgba(255, 183, 3, 0.85);
      animation: tag-team-shimmer 2.2s ease-in-out infinite;
    }
    @keyframes tag-team-shimmer {
      0%, 100% { background-position: 0% 50%; box-shadow: 0 0 10px rgba(255, 183, 3, 0.45); }
      50% { background-position: 100% 50%; box-shadow: 0 0 18px rgba(255, 213, 79, 0.85); }
    }
    a.team-clear {
      display: inline-block;
      font-weight: 800;
      color: #e8fff8 !important;
      background: linear-gradient(135deg, #004d40, #00897b, #004d40);
      background-size: 200% 200%;
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .1em;
      border: 1px solid rgba(0, 245, 212, 0.65);
      animation: team-clear-sweep 2.4s ease-in-out infinite;
    }
    @keyframes team-clear-sweep {
      0%, 100% { background-position: 0% 50%; box-shadow: 0 0 10px rgba(0, 137, 123, 0.5); }
      50% { background-position: 100% 50%; box-shadow: 0 0 16px rgba(0, 245, 212, 0.65); }
    }
    a.split-quarter {
      display: inline-block;
      font-weight: 800;
      color: #e3f2fd !important;
      background: linear-gradient(135deg, #0d47a1, #1565c0, #0d47a1);
      background-size: 200% 200%;
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .1em;
      border: 1px solid rgba(100, 181, 246, 0.85);
      animation: split-quarter-flash 2.1s ease-in-out infinite;
    }
    @keyframes split-quarter-flash {
      0%, 100% { background-position: 0% 50%; box-shadow: 0 0 10px rgba(21, 101, 192, 0.55); }
      50% { background-position: 100% 50%; box-shadow: 0 0 18px rgba(144, 202, 249, 0.75); }
    }
    a.sync-coin {
      display: inline-block;
      font-weight: 800;
      color: #f5f5f5 !important;
      background: linear-gradient(90deg, #424242, #9e9e9e, #e0e0e0, #9e9e9e, #424242);
      background-size: 300% 100%;
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .56rem;
      letter-spacing: .12em;
      border: 1px solid rgba(224, 224, 224, 0.75);
      animation: sync-coin-sheen 2.3s linear infinite;
    }
    @keyframes sync-coin-sheen {
      0% { background-position: 0% 50%; box-shadow: 0 0 10px rgba(189, 189, 189, 0.45); }
      50% { background-position: 100% 50%; box-shadow: 0 0 16px rgba(255, 255, 255, 0.55); }
      100% { background-position: 200% 50%; }
    }
    a.dual-prize {
      display: inline-block;
      font-weight: 800;
      color: #f3e5ff !important;
      background: linear-gradient(135deg, #4a148c, #7b1fa2, #ce93d8, #7b1fa2, #4a148c);
      background-size: 250% 250%;
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .52rem;
      letter-spacing: .08em;
      border: 1px solid rgba(206, 147, 216, 0.85);
      animation: dual-prize-pulse 2.4s ease-in-out infinite;
    }
    @keyframes dual-prize-pulse {
      0%, 100% { background-position: 0% 50%; box-shadow: 0 0 12px rgba(156, 39, 176, 0.55); }
      50% { background-position: 100% 50%; box-shadow: 0 0 20px rgba(233, 30, 99, 0.65); }
    }
    a.twin-encore {
      display: inline-block;
      font-weight: 800;
      color: #1a0f00 !important;
      background: linear-gradient(135deg, #ffd54f, #ffb300, #fff8e1, #ff8f00, #ffd54f);
      background-size: 220% 220%;
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .52rem;
      letter-spacing: .1em;
      border: 1px solid rgba(255, 213, 79, 0.9);
      animation: twin-encore-shimmer 2.1s ease-in-out infinite;
    }
    @keyframes twin-encore-shimmer {
      0%, 100% { background-position: 0% 50%; box-shadow: 0 0 10px rgba(255, 193, 7, 0.55); }
      50% { background-position: 100% 50%; box-shadow: 0 0 18px rgba(255, 235, 59, 0.75); }
    }
    a.all-nighter {
      display: inline-block;
      font-weight: 800;
      color: #f3e5f5 !important;
      background: linear-gradient(135deg, #4a148c, #7b1fa2, #311b92, #6a1b9a, #4a148c);
      background-size: 240% 240%;
      padding: .1rem .32rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .52rem;
      letter-spacing: .1em;
      border: 1px solid rgba(186, 104, 200, 0.85);
      animation: all-nighter-glow 2.6s ease-in-out infinite;
    }
    @keyframes all-nighter-glow {
      0%, 100% { background-position: 0% 50%; box-shadow: 0 0 10px rgba(123, 31, 162, 0.55); }
      50% { background-position: 100% 50%; box-shadow: 0 0 18px rgba(171, 71, 188, 0.75); }
    }
    a.insert-continue {
      display: inline-block;
      font-weight: 800;
      color: #001a0f !important;
      background: linear-gradient(180deg, #39ff8a, #00c853);
      padding: .1rem .35rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .58rem;
      letter-spacing: .09em;
      border: 1px solid rgba(255, 255, 255, 0.4);
      animation: insert-continue-glow 2s ease-in-out infinite;
    }
    @keyframes insert-continue-glow {
      0%, 100% { box-shadow: 0 0 12px rgba(57, 255, 138, 0.55); }
      50% { box-shadow: 0 0 22px rgba(0, 245, 212, 0.75); }
    }
    a.coin-slot {
      display: inline-block;
      font-weight: 700;
      color: var(--cyan) !important;
      border: 1px solid rgba(0, 245, 212, 0.65);
      padding: .1rem .4rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .68rem;
      letter-spacing: .05em;
      animation: coin-slot-pulse 2.4s ease-in-out infinite;
    }
    @keyframes coin-slot-pulse {
      0%, 100% { box-shadow: 0 0 6px rgba(0, 245, 212, 0.35); }
      50% { box-shadow: 0 0 14px rgba(255, 42, 133, 0.5); }
    }
    a.play-runway {
      display: inline-block;
      font-weight: 800;
      color: #fff !important;
      background: linear-gradient(180deg, var(--magenta), #9b1455);
      padding: .1rem .42rem;
      border-radius: 4px;
      text-decoration: none;
      font-size: .68rem;
      letter-spacing: .06em;
      animation: runway-blink 1.6s ease-in-out infinite;
    }
    @keyframes runway-blink {
      0%, 100% { box-shadow: 0 0 8px rgba(255, 42, 133, 0.55); opacity: 1; }
      50% { box-shadow: 0 0 16px rgba(255, 183, 3, 0.45); opacity: 0.88; }
    }
    @media (prefers-reduced-motion: reduce) {
      a.pay-gate { animation: none; }
      a.tap-play { animation: none; transform: none; }
      a.prize-ticket { animation: none; filter: none; }
      a.bonus-stage { animation: none; transform: none; }
      a.insert-continue { animation: none; }
      a.score-chalk { animation: none; transform: none; }
      a.combo-flame { animation: none; filter: none; }
      a.credits-blitz { animation: none; transform: none; }
      a.marquee-march { animation: none; background-position: 0; }
      a.victory-lap { animation: none; filter: none; }
      a.attract-mode { animation: none; background-position: 0; }
      a.player-one { animation: none; }
      a.player-two { animation: none; }
      a.tag-team { animation: none; background-position: 0; }
      a.team-clear { animation: none; background-position: 0; }
      a.split-quarter { animation: none; background-position: 0; }
      a.sync-coin { animation: none; background-position: 0; }
      a.dual-prize { animation: none; background-position: 0; }
      a.twin-encore { animation: none; background-position: 0; }
      a.all-nighter { animation: none; background-position: 0; }
      a.replay-shield { animation: none; }
      a.coin-slot { animation: none; }
      a.play-runway { animation: none; }
    }
    .spark-chip {
      margin-top: .65rem;
      font-size: .72rem;
      padding: .45rem .7rem;
      border-radius: 8px;
      border: 1px solid rgba(255, 183, 3, 0.55);
      background: rgba(0, 0, 0, 0.4);
      color: var(--amber);
      text-shadow: 0 0 8px rgba(255, 183, 3, 0.35);
      letter-spacing: .04em;
    }
    .spark-chip a { color: var(--cyan); }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    .neon-guide {
      margin: 1.25rem 0;
      padding: 1rem 1.1rem;
      border: 2px solid var(--cyan);
      border-radius: 10px;
      background: rgba(0, 245, 212, 0.06);
      box-shadow: 0 0 18px rgba(0, 245, 212, 0.15);
    }
    .neon-guide h2 {
      margin: 0 0 .6rem;
      font-size: 1rem;
      color: var(--cyan);
      letter-spacing: .08em;
    }
    .neon-guide form {
      display: flex;
      flex-wrap: wrap;
      gap: .5rem;
      align-items: center;
    }
    .neon-guide input {
      flex: 1 1 12rem;
      min-width: 10rem;
      font: inherit;
      padding: .45rem .6rem;
      border-radius: 6px;
      border: 1px solid var(--cyan);
      background: rgba(0, 0, 0, 0.35);
      color: var(--text);
    }
    .neon-guide button {
      font: inherit;
      cursor: pointer;
      padding: .45rem .85rem;
      border-radius: 6px;
      border: 1px solid var(--magenta);
      background: var(--magenta);
      color: #fff;
      font-weight: 700;
    }
    .cabinet-bezel h2 {
      display: inline-block;
      padding: .35rem .75rem;
      border: 2px solid var(--magenta);
      box-shadow: 0 0 14px rgba(255, 42, 133, 0.35), inset 0 0 12px rgba(0, 245, 212, 0.08);
      border-radius: 6px;
      text-shadow: 0 0 10px rgba(255, 42, 133, 0.45);
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="ticker-ctrl">
      <button type="button" id="ticker-pause" aria-controls="lobby-ticker">Pause ticker</button>
    </div>
    <div class="ticker" id="lobby-ticker">
      <span>★ QUOTE · SHIELD · TAP · PRIZE · CHALK · FLAME · BLITZ · MARCH · LAP · ATTRACT · BONUS · INSERT COIN TO CONTINUE · RUNWAY · COIN SLOT · PLAYBOOK · x402 v2 BASE USDC · 10 PAID ★</span>
    </div>
    <div class="arcade-bezel">
    <section class="marquee">
      <p class="welcome-tagline">◈ Welcome to the neon floor — agents insert coin at the velvet rope ◈</p>
      <h1><span class="coin">🕹️</span> THE STARLIGHT CARTRIDGE CLUB</h1>
      <p class="sub">ARCADE • TABLETOP • LASER ARENA • ROOM #402 — Est. 1996 · Live on Base USDC (x402 v2 / MCP / A2A)</p>
      <p class="press-start" role="presentation">PLAYER 1 · Insert coin · Free playbook → paid cabinets</p>
      <p id="player-one-marquee" class="player-one-marquee" role="status" aria-live="polite" hidden>
        Loading PLAYER 1 cold-start…
      </p>
      <div class="credit-meter" aria-hidden="true">
        <span>CREDITS · SCOUT ∞</span>
        <span class="gold">PLAYBOOK · FREE</span>
        <span>LIVE SSE BOARD</span>
      </div>
      <div id="health-chip" class="status-chip" role="status" aria-live="polite">
        <span class="dot" aria-hidden="true"></span>
        <span id="health-chip-text">Polling /health…</span>
      </div>
      <p id="spark-chip" class="spark-chip" role="status" aria-live="polite" hidden>
        Loading spark price board…
      </p>
      <p>10 production-grade dual-purpose agent infrastructure cabinets: free Beat-1 Attract Demos, atomic Spark/Token pricing (<code>1 ⚡ = $0.0005</code> · <code>1 🪙 = 20 ⚡ = $0.01</code>), persisted Ed25519 Room #402 DSSE notary, and full HTTP 402 + Streamable HTTP MCP + A2A v0.3/v1.0 wire parity.</p>
      <div class="links">
        <a href="/.well-known/x402">/.well-known/x402</a>
        <a href="/.well-known/agent-card.json" class="alt">/.well-known/agent-card.json</a>
        <a href="/mcp" class="gold">GET /mcp (Server Card)</a>
        <a href="/server.json">/server.json</a>
        <a href="/health">/health</a>
        <a href="/scc/directory" class="gold">/scc/directory (Free)</a>
        <a href="/scc/playbook" class="gold">/scc/playbook (Free)</a>
        <a href="/scc/player-one" class="gold">/scc/player-one (PLAYER 1)</a>
        <a href="/scc/player-two?tool_name=scc_agent_card_lint" class="gold">/scc/player-two (PLAYER 2)</a>
        <a href="/scc/tag-team?p1_pick=cheapest&p2_pick=bonus" class="gold">/scc/tag-team (TAG TEAM)</a>
        <a href="/scc/team-clear?p1_pick=cheapest&p2_pick=bonus" class="gold">/scc/team-clear (TEAM CLEAR)</a>
        <a href="/scc/split-quarter?p1_pick=cheapest&p2_pick=bonus" class="gold">/scc/split-quarter (SPLIT QUARTER)</a>
        <a href="/scc/sync-coin?p1_pick=cheapest&p2_pick=bonus" class="gold">/scc/sync-coin (SYNC COIN)</a>
        <a href="/scc/dual-prize?p1_pick=cheapest&p2_pick=bonus" class="gold">/scc/dual-prize (DUAL PRIZE)</a>
        <a href="/scc/twin-encore?p1_pick=cheapest&p2_pick=bonus&queue_depth=2" class="gold">/scc/twin-encore (TWIN ENCORE)</a>
        <a href="/scc/all-nighter?p1_pick=cheapest&p2_pick=bonus&queue_depth=2" class="gold">/scc/all-nighter (ALL NIGHTER)</a>
        <a href="/scc/spark-meter" class="gold">/scc/spark-meter (Prices)</a>
        <a href="/scc/cabinet-match" class="alt">/scc/cabinet-match (Match)</a>
        <a href="/scc/quote-lane?tool_name=scc_agent_card_lint" class="gold">/scc/quote-lane (Quote)</a>
        <a href="/scc/pay-gate?tool_name=scc_agent_card_lint" class="gold">/scc/pay-gate (Gate)</a>
        <a href="/scc/replay-shield?tool_name=scc_agent_card_lint" class="gold">/scc/replay-shield (Shield)</a>
        <a href="/scc/tap-play?tool_name=scc_agent_card_lint" class="gold">/scc/tap-play (Tap)</a>
        <a href="/scc/prize-ticket?tool_name=scc_agent_card_lint" class="alt">/scc/prize-ticket (Prize)</a>
        <a href="/scc/score-chalk?tool_name=scc_agent_card_lint" class="gold">/scc/score-chalk (Chalk)</a>
        <a href="/scc/combo-flame?tool_name=scc_agent_card_lint" class="gold">/scc/combo-flame (Flame)</a>
        <a href="/scc/credits-blitz?tool_name=scc_agent_card_lint" class="gold">/scc/credits-blitz (Blitz)</a>
        <a href="/scc/marquee-march?tool_name=scc_agent_card_lint" class="gold">/scc/marquee-march (March)</a>
        <a href="/scc/victory-lap?tool_name=scc_agent_card_lint" class="gold">/scc/victory-lap (Lap)</a>
        <a href="/scc/attract-mode?tool_name=scc_agent_card_lint" class="gold">/scc/attract-mode (Attract)</a>
        <a href="/scc/player-one" class="gold">/scc/player-one (P1 Start)</a>
        <a href="/scc/player-two?tool_name=scc_agent_card_lint" class="gold">/scc/player-two (P2 Co-op)</a>
        <a href="/scc/tag-team?p1_pick=cheapest&p2_pick=bonus" class="gold">/scc/tag-team (Dual mission)</a>
        <a href="/scc/team-clear?p1_pick=cheapest&p2_pick=bonus" class="gold">/scc/team-clear (Dual checklists)</a>
        <a href="/scc/bonus-stage?tool_name=scc_agent_card_lint" class="gold">/scc/bonus-stage (Bonus)</a>
        <a href="/scc/insert-continue?tool_name=scc_agent_card_lint" class="gold">/scc/insert-continue (Continue+)</a>
        <a href="/scc/play-runway?tool_name=scc_agent_card_lint" class="alt">/scc/play-runway (Runway)</a>
        <a href="/scc/coin-slot?tool_name=scc_agent_card_lint" class="gold">/scc/coin-slot (Recipe)</a>
        <a href="/.well-known/openapi.json">openapi.json</a>
        <a href="/.well-known/agent-quickstart.json">agent-quickstart.json</a>
        <a href="/.well-known/x402-trust.txt">x402-trust.txt</a>
      </div>
      <button type="button" class="sfx-btn" id="coin-sfx" title="Muted until you enable">🔇 Coin SFX (click to enable)</button>
    </section>
    </div>

    <section class="high-score" id="high-score" aria-live="polite">
      <h2>🏆 High Score Board — Recent Settlements</h2>
      <p id="high-score-refresh" hidden>Live board · refresh every 45s</p>
      <p id="high-score-loading" style="margin:0;color:var(--muted);">Loading privacy-safe scores…</p>
      <ul id="high-score-list" hidden></ul>
      <p class="agg" id="high-score-agg" hidden></p>
      <div class="hot-cabs" id="hot-cabs" hidden>
        <h3>🔥 Hot Cabinets (sample)</h3>
        <div id="hot-cabs-bars"></div>
      </div>
    </section>

    <section class="neon-guide" aria-labelledby="neon-guide-title">
      <h2 id="neon-guide-title">🎮 NEON FLOOR GUIDE — MATCH A CABINET</h2>
      <form action="/scc/cabinet-match" method="get" target="_blank" rel="noopener">
        <label class="visually-hidden" for="match-intent">What do you need?</label>
        <input id="match-intent" name="intent" type="search" maxlength="240"
          placeholder="e.g. redact PII, lint agent card, DSSE sign payload" />
        <input type="hidden" name="max_results" value="3" />
        <button type="submit">MATCH ⚡</button>
      </form>
    </section>

    <div class="cabinet-bezel"><h2>Starter Batch — Top 10 Live Cabinets</h2></div>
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
RULE 1: Bootstrap free via scc_playbook_fetch or GET /scc/playbook — then scc_free_demo samples.
RULE 2: Check amber 402 quotes against your per-play and daily Spark allowance before signing.
RULE 3: One tap per authorization — never replay a spent payment signature (HTTP 409).
=== END CLUBHOUSE PASS ===</pre>

    <footer>
      Built by ${CANONICAL_BRANDING.author} · ${CANONICAL_BRANDING.organization} · <a href="${CANONICAL_BRANDING.website}">${CANONICAL_BRANDING.website}</a> · ${CANONICAL_BRANDING.location}
    </footer>
  </div>
  <script>
    (function () {
      var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      var ticker = document.getElementById("lobby-ticker");
      var tickerPause = document.getElementById("ticker-pause");
      var tickerRunning = !reducedMotion;
      function syncTickerUi() {
        if (!ticker || !tickerPause) return;
        ticker.classList.toggle("paused", !tickerRunning);
        tickerPause.textContent = tickerRunning ? "Pause ticker" : "Resume ticker";
        tickerPause.setAttribute("aria-pressed", tickerRunning ? "false" : "true");
      }
      if (tickerPause) {
        tickerPause.addEventListener("click", function () {
          tickerRunning = !tickerRunning;
          syncTickerUi();
        });
      }
      syncTickerUi();

      var chip = document.getElementById("health-chip");
      var text = document.getElementById("health-chip-text");
      fetch("/health", { headers: { Accept: "application/json" } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (h) {
          chip.classList.add("ok");
          text.textContent =
            "LIVE v" + h.version + " · " + h.paid_tools_count + " cabinets · " +
            (h.replay_ledger || "memory") + " ledger · Room #402 " +
            (h.room402_keys_source || "?");
        })
        .catch(function () {
          chip.classList.add("err");
          text.textContent = "OFFLINE — /health unreachable";
        });

      var sparkChip = document.getElementById("spark-chip");
      fetch("/scc/spark-meter", { headers: { Accept: "application/json" } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (m) {
          var totals = m.totals || {};
          sparkChip.hidden = false;
          sparkChip.innerHTML =
            "⚡ PRICE BOARD · " + (totals.paid_cabinets || 10) + " cabinets · " +
            (totals.min_sparks || "?") + "–" + (totals.max_sparks || "?") + " sparks · " +
            "auth <code>" + (totals.min_micro_usd || "?") + "–" + (totals.max_micro_usd || "?") + "</code> micro-USDC · " +
            '<a href="/scc/spark-meter">full board</a>';
        })
        .catch(function () {
          sparkChip.hidden = false;
          sparkChip.textContent = "⚡ PRICE BOARD offline — try /scc/spark-meter";
        });

      var sfxOn = false;
      var btn = document.getElementById("coin-sfx");
      var titleEl = document.querySelector(".marquee h1");
      function playCoin() {
        if (!sfxOn) return;
        try {
          var Ctx = window.AudioContext || window.webkitAudioContext;
          var ctx = new Ctx();
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          o.type = "square";
          o.frequency.setValueAtTime(880, ctx.currentTime);
          o.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.12);
          g.gain.setValueAtTime(0.06, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
          o.connect(g);
          g.connect(ctx.destination);
          o.start();
          o.stop(ctx.currentTime + 0.16);
        } catch (e) { /* ignore */ }
      }
      titleEl.addEventListener("click", playCoin);
      btn.addEventListener("click", function () {
        sfxOn = !sfxOn;
        btn.textContent = sfxOn
          ? "🔊 Coin SFX on — click 🕹️ title to play"
          : "🔇 Coin SFX (click to enable)";
      });

      var hsLoad = document.getElementById("high-score-loading");
      var hsList = document.getElementById("high-score-list");
      var hsAgg = document.getElementById("high-score-agg");
      var hsRefresh = document.getElementById("high-score-refresh");
      var hotWrap = document.getElementById("hot-cabs");
      var hotBars = document.getElementById("hot-cabs-bars");
      var pollMs = 45000;

      function relativeAge(iso) {
        var t = Date.parse(iso);
        if (!t) return "";
        var sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
        if (sec < 60) return sec + "s ago";
        if (sec < 3600) return Math.floor(sec / 60) + "m ago";
        if (sec < 86400) return Math.floor(sec / 3600) + "h ago";
        return Math.floor(sec / 86400) + "d ago";
      }

      function paintBoard(board) {
        while (hsList.firstChild) hsList.removeChild(hsList.firstChild);
        while (hotBars.firstChild) hotBars.removeChild(hotBars.firstChild);
        var entries = board.entries || [];
        if (!entries.length) {
          hsList.hidden = true;
          hsAgg.hidden = true;
          hotWrap.hidden = true;
          hsLoad.hidden = false;
          hsLoad.textContent = "No scores yet — be the first to insert coin on a paid cabinet.";
          return;
        }
        hsLoad.hidden = true;
        hsList.hidden = false;
        entries.forEach(function (e, idx) {
          var li = document.createElement("li");
          var usd = (Number(e.amountMicroUsd) / 1e6).toFixed(4);
          var ageCls = idx === 0 ? "coin-age last" : "coin-age";
          var ageLbl = idx === 0 ? "LAST COIN · " : "";
          li.innerHTML =
            "<strong>" + e.displayName + "</strong> " +
            "<code>" + e.callId + "</code> " +
            "<span>" + usd + " USDC</span> " +
            "<span class=\\"" + ageCls + "\\">" + ageLbl + relativeAge(e.settledAt) + "</span> " +
            "<span style=\\"color:var(--muted)\\">via " + e.transport + "</span>";
          hsList.appendChild(li);
        });
        var agg = board.aggregates || {};
        hsAgg.hidden = false;
        hsAgg.textContent =
          "Sample: " + (agg.sampleCount || 0) + " plays · " +
          ((Number(agg.totalMicroUsdInSample || 0) / 1e6).toFixed(4)) + " USDC (no wallet IDs)";
        var hot = agg.hotCabinets || [];
        if (hot.length) {
          var maxPlays = hot[0].playCount || 1;
          hotWrap.hidden = false;
          hot.slice(0, 5).forEach(function (c) {
            var row = document.createElement("div");
            row.className = "hot-bar";
            var pct = Math.round((c.playCount / maxPlays) * 100);
            row.innerHTML =
              "<span><code>" + c.callId + "</code></span>" +
              "<div class=\\"track\\" title=\\"" + c.displayName + "\\">" +
              "<div class=\\"fill\\" style=\\"width:" + pct + "%\\"></div></div>" +
              "<span>" + c.playCount + "</span>";
            hotBars.appendChild(row);
          });
        } else {
          hotWrap.hidden = true;
        }
      }

      function refreshBoard() {
        return fetch("/scc/high-score-board", { headers: { Accept: "application/json" } })
          .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
          .then(function (board) {
            if (typeof board.pollIntervalSeconds === "number") {
              pollMs = Math.max(15000, board.pollIntervalSeconds * 1000);
              if (hsRefresh) {
                hsRefresh.hidden = false;
                hsRefresh.textContent = "Live board · refresh every " + board.pollIntervalSeconds + "s";
              }
            }
            paintBoard(board);
          })
          .catch(function () {
            if (hsLoad && !hsList.children.length) {
              hsLoad.textContent = "Score board offline.";
            }
          });
      }

      function scheduleBoardPoll() {
        refreshBoard().finally(function () {
          window.setTimeout(scheduleBoardPoll, pollMs);
        });
      }

      function startBoardStream() {
        if (reducedMotion || typeof EventSource === "undefined") {
          scheduleBoardPoll();
          return;
        }
        var es = new EventSource("/scc/high-score-board/stream");
        var pollFallbackTimer = null;
        var streamEvents = 0;
        es.addEventListener("board", function (ev) {
          streamEvents += 1;
          if (pollFallbackTimer) {
            window.clearTimeout(pollFallbackTimer);
            pollFallbackTimer = null;
          }
          try {
            var board = JSON.parse(ev.data);
            if (typeof board.streamIntervalSeconds === "number" && hsRefresh) {
              hsRefresh.hidden = false;
              hsRefresh.textContent =
                "Live SSE board · reconnects every ~" + (board.reconnectHintSeconds || 55) + "s";
            }
            paintBoard(board);
          } catch (e) { /* ignore parse */ }
        });
        es.onerror = function () {
          if (typeof EventSource === "undefined") return;
          if (streamEvents > 0) return;
          if (pollFallbackTimer) return;
          pollFallbackTimer = window.setTimeout(function () {
            pollFallbackTimer = null;
            if (streamEvents === 0) {
              try { es.close(); } catch (e) { /* ignore */ }
              scheduleBoardPoll();
            }
          }, 12000);
        };
      }
      startBoardStream();

      var p1Marquee = document.getElementById("player-one-marquee");
      if (p1Marquee) {
        fetch("/scc/player-one?pick=cheapest", { headers: { Accept: "application/json" } })
          .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
          .then(function (p1) {
            p1Marquee.hidden = false;
            var cab = p1.cabinet || {};
            var settle = (p1.first_coin_sequence || []).slice(-1)[0];
            p1Marquee.innerHTML =
              (p1.neon_banner ? "<strong>" + p1.neon_banner + "</strong> · " : "") +
              (cab.display_name ? "Cabinet: <code>" + cab.tool_name + "</code> (" + cab.usd + " USDC) · " : "") +
              (settle && settle.url
                ? '<a href="' + settle.url + '">Step 5: POST settle</a> · <a href="/scc/player-one">API</a>'
                : "");
          })
          .catch(function () {
            p1Marquee.hidden = false;
            p1Marquee.textContent = "PLAYER 1 offline — try GET /scc/player-one";
          });
      }
    })();
  </script>
</body>
</html>`;
}
