import type { RuntimeConfig } from "./config.ts";

/** JSON poll interval advertised on /scc/high-score-board and the lobby fallback. */
export const LOBBY_POLL_INTERVAL_SECONDS = 45;

/** SSE push interval — keep comfortably below serverless max stream window. */
export const LOBBY_STREAM_INTERVAL_MS = 18_000;

/** Serverless stream window (must stay below Vercel function maxDuration with headroom). */
export const LOBBY_STREAM_MAX_MS = 55_000;

export function buildLiveLobbyHints(config: RuntimeConfig): Record<string, unknown> {
  return {
    poll_url: `${config.publicBaseUrl}/scc/high-score-board`,
    stream_url: `${config.publicBaseUrl}/scc/high-score-board/stream`,
    stream_accept: "text/event-stream",
    poll_interval_seconds: LOBBY_POLL_INTERVAL_SECONDS,
    stream_interval_seconds: LOBBY_STREAM_INTERVAL_MS / 1000,
    stream_reconnect_hint_seconds: Math.ceil(LOBBY_STREAM_MAX_MS / 1000),
    agent_note:
      "GET poll_url with Accept: application/json for a one-shot privacy-safe board. stream_url is for EventSource (browser lobby auto-reconnects). MCP: scc_playbook_fetch with include_live_lobby true embeds a snapshot.",
  };
}