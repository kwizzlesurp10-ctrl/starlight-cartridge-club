#!/usr/bin/env node
/**
 * Quick production smoke checks (non-destructive GETs).
 * Usage: BASE_URL=https://starlight-cartridge-club.vercel.app node scripts/deploy-check.mjs
 */
const base = (process.env.BASE_URL || "https://starlight-cartridge-club.vercel.app").replace(
  /\/$/,
  "",
);

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

const paths = [
  "/health",
  "/.well-known/agent-quickstart.json",
  "/scc/spark-meter",
  "/scc/playbook",
  "/scc/cabinet-match?intent=dsse&max_results=1",
  "/scc/coin-slot?tool_name=scc_dsse_attestation_wrap&transport=http",
  "/scc/play-runway?tool_name=scc_agent_card_lint&include_recipes=0",
  "/scc/quote-lane?tool_name=scc_agent_card_lint&transport=http",
  "/scc/pay-gate?tool_name=scc_agent_card_lint",
  "/scc/tap-play?tool_name=scc_agent_card_lint&include_recipes=0",
  "/scc/prize-ticket?tool_name=scc_agent_card_lint&transport=http",
  "/scc/bonus-stage?tool_name=scc_agent_card_lint&max_results=2",
  "/scc/insert-continue?tool_name=scc_agent_card_lint&include_recipes=0",
];

let failed = 0;

async function checkJson(path, validate) {
  const url = `${base}${path}`;
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      console.log("FAIL", res.status, path);
      failed += 1;
      return;
    }
    const body = await res.json();
    const err = validate(body);
    if (err) {
      console.log("FAIL", path, err);
      failed += 1;
      return;
    }
    console.log("OK", res.status, path);
  } catch (err) {
    console.log("FAIL", path, err instanceof Error ? err.message : String(err));
    failed += 1;
  }
}

await checkJson("/health", (h) => {
  if (!h.ok) return "health.ok not true";
  if (typeof h.tools_count !== "number") return "missing tools_count";
  return null;
});

await checkJson("/.well-known/agent-quickstart.json", (q) => {
  if (!String(q.payTo || "").toLowerCase().includes(PAY_TO.slice(0, 10))) return "payTo mismatch";
  if (!q.freeTools?.includes("scc_cabinet_match")) return "missing scc_cabinet_match in freeTools";
  if (!q.freeTools?.includes("scc_coin_slot")) return "missing scc_coin_slot in freeTools";
  if (!q.freeTools?.includes("scc_play_runway")) return "missing scc_play_runway in freeTools";
  if (!q.freeTools?.includes("scc_quote_lane")) return "missing scc_quote_lane in freeTools";
  if (!q.freeTools?.includes("scc_pay_gate")) return "missing scc_pay_gate in freeTools";
  if (!q.freeTools?.includes("scc_tap_play")) return "missing scc_tap_play in freeTools";
  if (!q.freeTools?.includes("scc_prize_ticket")) return "missing scc_prize_ticket in freeTools";
  if (!q.freeTools?.includes("scc_bonus_stage")) return "missing scc_bonus_stage in freeTools";
  if (!q.freeTools?.includes("scc_insert_continue")) return "missing scc_insert_continue in freeTools";
  if (!q.freeTools?.includes("scc_replay_shield")) return "missing scc_replay_shield in freeTools";
  if (!q.freeTools?.includes("scc_score_chalk")) return "missing scc_score_chalk in freeTools";
  if (!q.freeTools?.includes("scc_combo_flame")) return "missing scc_combo_flame in freeTools";
  if (!q.freeTools?.includes("scc_credits_blitz")) return "missing scc_credits_blitz in freeTools";
  if (!q.freeTools?.includes("scc_marquee_march")) return "missing scc_marquee_march in freeTools";
  if (!q.freeTools?.includes("scc_victory_lap")) return "missing scc_victory_lap in freeTools";
  if (!q.freeTools?.includes("scc_attract_mode")) return "missing scc_attract_mode in freeTools";
  if (!q.freeTools?.includes("scc_player_one")) return "missing scc_player_one in freeTools";
  if (!q.freeTools?.includes("scc_player_two")) return "missing scc_player_two in freeTools";
  if (!q.freeTools?.includes("scc_tag_team")) return "missing scc_tag_team in freeTools";
  if (!q.freeTools?.includes("scc_team_clear")) return "missing scc_team_clear in freeTools";
  if (!q.freeTools?.includes("scc_split_quarter")) return "missing scc_split_quarter in freeTools";
  if (!q.freeTools?.includes("scc_sync_coin")) return "missing scc_sync_coin in freeTools";
  if (!q.freeTools?.includes("scc_dual_prize")) return "missing scc_dual_prize in freeTools";
  if (!q.freeTools?.includes("scc_twin_encore")) return "missing scc_twin_encore in freeTools";
  if (!q.freeTools?.includes("scc_all_nighter")) return "missing scc_all_nighter in freeTools";
  if (!q.discovery?.cabinetMatch) return "missing discovery.cabinetMatch";
  if (!q.discovery?.coinSlot) return "missing discovery.coinSlot";
  if (!q.discovery?.playRunway) return "missing discovery.playRunway";
  if (!q.discovery?.quoteLane) return "missing discovery.quoteLane";
  if (!q.discovery?.payGate) return "missing discovery.payGate";
  if (!q.discovery?.tapPlay) return "missing discovery.tapPlay";
  if (!q.discovery?.prizeTicket) return "missing discovery.prizeTicket";
  if (!q.discovery?.bonusStage) return "missing discovery.bonusStage";
  if (!q.discovery?.insertContinue) return "missing discovery.insertContinue";
  if (!q.discovery?.replayShield) return "missing discovery.replayShield";
  if (!q.discovery?.scoreChalk) return "missing discovery.scoreChalk";
  if (!q.discovery?.comboFlame) return "missing discovery.comboFlame";
  if (!q.discovery?.creditsBlitz) return "missing discovery.creditsBlitz";
  if (!q.discovery?.marqueeMarch) return "missing discovery.marqueeMarch";
  if (!q.discovery?.victoryLap) return "missing discovery.victoryLap";
  if (!q.discovery?.attractMode) return "missing discovery.attractMode";
  if (!q.discovery?.playerOne) return "missing discovery.playerOne";
  if (!q.discovery?.playerTwo) return "missing discovery.playerTwo";
  if (!q.discovery?.tagTeam) return "missing discovery.tagTeam";
  if (!q.discovery?.teamClear) return "missing discovery.teamClear";
  if (!q.discovery?.splitQuarter) return "missing discovery.splitQuarter";
  if (!q.discovery?.syncCoin) return "missing discovery.syncCoin";
  if (!q.discovery?.dualPrize) return "missing discovery.dualPrize";
  if (!q.discovery?.twinEncore) return "missing discovery.twinEncore";
  if (!q.discovery?.allNighter) return "missing discovery.allNighter";
  return null;
});

await checkJson("/scc/spark-meter", (m) => {
  if (m.schema !== "starlight-cartridge-club/spark-meter/v1") return "bad spark-meter schema";
  if (String(m.pay_to || "").toLowerCase() !== PAY_TO) return "spark-meter pay_to mismatch";
  return null;
});

await checkJson("/scc/playbook", (p) => {
  if (!p.spark_meter?.totals) return "playbook missing embedded spark_meter";
  if (!p.http_cabinet_match_url) return "playbook missing http_cabinet_match_url";
  if (!p.http_coin_slot_url) return "playbook missing http_coin_slot_url";
  if (!p.http_play_runway_url) return "playbook missing http_play_runway_url";
  if (!p.http_quote_lane_url) return "playbook missing http_quote_lane_url";
  if (!p.http_pay_gate_url) return "playbook missing http_pay_gate_url";
  if (!p.http_tap_play_url) return "playbook missing http_tap_play_url";
  if (!p.http_prize_ticket_url) return "playbook missing http_prize_ticket_url";
  if (!p.http_bonus_stage_url) return "playbook missing http_bonus_stage_url";
  if (!p.http_insert_continue_url) return "playbook missing http_insert_continue_url";
  if (!p.http_replay_shield_url) return "playbook missing http_replay_shield_url";
  if (!p.http_score_chalk_url) return "playbook missing http_score_chalk_url";
  if (!p.http_combo_flame_url) return "playbook missing http_combo_flame_url";
  if (!p.http_credits_blitz_url) return "playbook missing http_credits_blitz_url";
  if (!p.http_marquee_march_url) return "playbook missing http_marquee_march_url";
  if (!p.http_victory_lap_url) return "playbook missing http_victory_lap_url";
  if (!p.http_attract_mode_url) return "playbook missing http_attract_mode_url";
  if (!p.http_player_one_url) return "playbook missing http_player_one_url";
  if (!p.http_player_two_url) return "playbook missing http_player_two_url";
  if (!p.http_tag_team_url) return "playbook missing http_tag_team_url";
  if (!p.http_team_clear_url) return "playbook missing http_team_clear_url";
  if (!p.http_split_quarter_url) return "playbook missing http_split_quarter_url";
  if (!p.http_sync_coin_url) return "playbook missing http_sync_coin_url";
  if (!p.http_dual_prize_url) return "playbook missing http_dual_prize_url";
  if (!p.http_twin_encore_url) return "playbook missing http_twin_encore_url";
  if (!p.http_all_nighter_url) return "playbook missing http_all_nighter_url";
  return null;
});

await checkJson("/scc/cabinet-match?intent=dsse&max_results=1", (c) => {
  if (c.schema !== "starlight-cartridge-club/cabinet-match/v1") return "bad cabinet-match schema";
  if (!Array.isArray(c.matches) || !c.matches.length) return "no matches returned";
  if (!c.matches[0]?.coin_slot_url) return "match missing coin_slot_url";
  if (!c.matches[0]?.play_runway_url) return "match missing play_runway_url";
  if (!c.matches[0]?.quote_lane_url) return "match missing quote_lane_url";
  if (!c.matches[0]?.pay_gate_url) return "match missing pay_gate_url";
  if (!c.matches[0]?.tap_play_url) return "match missing tap_play_url";
  if (!c.matches[0]?.prize_ticket_url) return "match missing prize_ticket_url";
  if (!c.matches[0]?.bonus_stage_url) return "match missing bonus_stage_url";
  if (!c.matches[0]?.insert_continue_url) return "match missing insert_continue_url";
  if (!c.matches[0]?.replay_shield_url) return "match missing replay_shield_url";
  if (!c.matches[0]?.score_chalk_url) return "match missing score_chalk_url";
  if (!c.matches[0]?.combo_flame_url) return "match missing combo_flame_url";
  if (!c.matches[0]?.credits_blitz_url) return "match missing credits_blitz_url";
  if (!c.matches[0]?.marquee_march_url) return "match missing marquee_march_url";
  if (!c.matches[0]?.victory_lap_url) return "match missing victory_lap_url";
  if (!c.matches[0]?.attract_mode_url) return "match missing attract_mode_url";
  if (!c.matches[0]?.player_one_url) return "match missing player_one_url";
  if (!c.matches[0]?.player_two_url) return "match missing player_two_url";
  if (!c.matches[0]?.tag_team_url) return "match missing tag_team_url";
  if (!c.matches[0]?.team_clear_url) return "match missing team_clear_url";
  if (!c.matches[0]?.split_quarter_url) return "match missing split_quarter_url";
  if (!c.matches[0]?.sync_coin_url) return "match missing sync_coin_url";
  if (!c.matches[0]?.dual_prize_url) return "match missing dual_prize_url";
  if (!c.matches[0]?.twin_encore_url) return "match missing twin_encore_url";
  if (!c.matches[0]?.all_nighter_url) return "match missing all_nighter_url";
  return null;
});

await checkJson("/scc/coin-slot?tool_name=scc_dsse_attestation_wrap&transport=http", (s) => {
  if (s.schema !== "starlight-cartridge-club/coin-slot/v1") return "bad coin-slot schema";
  if (String(s.pay_to || "").toLowerCase() !== PAY_TO) return "coin-slot pay_to mismatch";
  if (!s.recipes?.http) return "missing http recipe";
  return null;
});

await checkJson("/scc/play-runway?tool_name=scc_agent_card_lint&include_recipes=0", (r) => {
  if (r.schema !== "starlight-cartridge-club/play-runway/v1") return "bad play-runway schema";
  if (String(r.pay_to || "").toLowerCase() !== PAY_TO) return "play-runway pay_to mismatch";
  if (!Array.isArray(r.runway_steps) || r.runway_steps.length < 25) return "missing runway_steps";
  if (r.runway_steps[5]?.phase !== "replay_shield") return "missing replay_shield step";
  if (r.runway_steps[9]?.phase !== "bonus_stage") return "missing bonus_stage step";
  if (r.runway_steps[10]?.phase !== "insert_continue") return "missing insert_continue step";
  if (r.runway_steps[11]?.phase !== "score_chalk") return "missing score_chalk step";
  if (r.runway_steps[12]?.phase !== "combo_flame") return "missing combo_flame step";
  if (r.runway_steps[13]?.phase !== "credits_blitz") return "missing credits_blitz step";
  if (r.runway_steps[14]?.phase !== "marquee_march") return "missing marquee_march step";
  if (r.runway_steps[15]?.phase !== "victory_lap") return "missing victory_lap step";
  if (r.runway_steps[16]?.phase !== "attract_mode") return "missing attract_mode step";
  if (r.runway_steps[17]?.phase !== "player_one") return "missing player_one step";
  if (r.runway_steps[18]?.phase !== "player_two") return "missing player_two step";
  if (r.runway_steps[19]?.phase !== "tag_team") return "missing tag_team step";
  if (r.runway_steps[20]?.phase !== "team_clear") return "missing team_clear step";
  if (r.runway_steps[21]?.phase !== "split_quarter") return "missing split_quarter step";
  if (r.runway_steps[22]?.phase !== "sync_coin") return "missing sync_coin step";
  if (r.runway_steps[23]?.phase !== "dual_prize") return "missing dual_prize step";
  if (r.runway_steps[24]?.phase !== "twin_encore") return "missing twin_encore step";
  if (r.runway_steps[25]?.phase !== "all_nighter") return "missing all_nighter step";
  return null;
});

await checkJson("/scc/quote-lane?tool_name=scc_agent_card_lint&transport=http", (q) => {
  if (q.schema !== "starlight-cartridge-club/quote-lane/v1") return "bad quote-lane schema";
  if (String(q.pay_to || "").toLowerCase() !== PAY_TO) return "quote-lane pay_to mismatch";
  if (!q.quotes?.http?.payment_required) return "missing http payment_required quote";
  return null;
});

await checkJson("/scc/pay-gate?tool_name=scc_agent_card_lint", (g) => {
  if (g.schema !== "starlight-cartridge-club/pay-gate/v1") return "bad pay-gate schema";
  if (String(g.pay_to || "").toLowerCase() !== PAY_TO) return "pay-gate pay_to mismatch";
  if (g.mode !== "checklist") return "expected checklist mode without payment";
  return null;
});

await checkJson("/scc/tap-play?tool_name=scc_agent_card_lint&include_recipes=0", (t) => {
  if (t.schema !== "starlight-cartridge-club/tap-play/v1") return "bad tap-play schema";
  if (String(t.pay_to || "").toLowerCase() !== PAY_TO) return "tap-play pay_to mismatch";
  if (!t.tap_requests?.http?.curl_template) return "missing http tap template";
  return null;
});

await checkJson("/scc/prize-ticket?tool_name=scc_agent_card_lint&transport=http", (p) => {
  if (p.schema !== "starlight-cartridge-club/prize-ticket/v1") return "bad prize-ticket schema";
  if (String(p.pay_to || "").toLowerCase() !== PAY_TO) return "prize-ticket pay_to mismatch";
  if (p.mode !== "playbook") return "expected playbook mode";
  if (!p.victory_artifacts?.http) return "missing http victory artifacts";
  if (!p.funnel?.bonus_stage) return "missing funnel.bonus_stage";
  return null;
});

await checkJson("/scc/bonus-stage?tool_name=scc_agent_card_lint&max_results=2", (b) => {
  if (b.schema !== "starlight-cartridge-club/bonus-stage/v1") return "bad bonus-stage schema";
  if (String(b.pay_to || "").toLowerCase() !== PAY_TO) return "bonus-stage pay_to mismatch";
  if (!Array.isArray(b.bonus_cabinets) || b.bonus_cabinets.length < 1) return "no bonus cabinets";
  if (b.bonus_cabinets.some((c) => c.tool_name === "scc_agent_card_lint")) {
    return "cleared cabinet must not appear in bonus list";
  }
  if (!b.bonus_cabinets[0]?.play_runway_url) return "missing play_runway_url on bonus";
  if (!b.funnel?.insert_continue) return "missing funnel.insert_continue";
  return null;
});

await checkJson("/scc/replay-shield?tool_name=scc_agent_card_lint&transport=http", (rs) => {
  if (rs.schema !== "starlight-cartridge-club/replay-shield/v1") return "bad replay-shield schema";
  if (String(rs.pay_to || "").toLowerCase() !== PAY_TO) return "replay-shield pay_to mismatch";
  if (!Array.isArray(rs.payment_retry_matrix) || !rs.payment_retry_matrix.length) {
    return "missing payment_retry_matrix";
  }
  if (!rs.funnel?.tap_play) return "missing funnel.tap_play";
  return null;
});

await checkJson("/scc/insert-continue?tool_name=scc_agent_card_lint&include_recipes=0", (i) => {
  if (i.schema !== "starlight-cartridge-club/insert-continue/v1") return "bad insert-continue schema";
  if (String(i.pay_to || "").toLowerCase() !== PAY_TO) return "insert-continue pay_to mismatch";
  if (!i.next_cabinet?.tool_name) return "missing next_cabinet";
  if (i.next_cabinet.tool_name === "scc_agent_card_lint") return "next must differ from cleared";
  if (!i.next_play_runway?.runway_steps?.length) return "missing embedded play-runway";
  return null;
});

await checkJson("/scc/score-chalk?tool_name=scc_agent_card_lint", (sc) => {
  if (sc.schema !== "starlight-cartridge-club/score-chalk/v1") return "bad score-chalk schema";
  if (String(sc.pay_to || "").toLowerCase() !== PAY_TO) return "score-chalk pay_to mismatch";
  if (!sc.live_lobby?.poll_url) return "missing live_lobby.poll_url";
  if (!Array.isArray(sc.chalk_steps) || !sc.chalk_steps.length) return "missing chalk_steps";
  if (!sc.funnel?.high_score_board) return "missing funnel.high_score_board";
  if (!sc.funnel?.combo_flame) return "missing funnel.combo_flame";
  return null;
});

await checkJson("/scc/combo-flame?tool_name=scc_agent_card_lint", (cf) => {
  if (cf.schema !== "starlight-cartridge-club/combo-flame/v1") return "bad combo-flame schema";
  if (String(cf.pay_to || "").toLowerCase() !== PAY_TO) return "combo-flame pay_to mismatch";
  if (!cf.bonus_pick?.tool_name) return "missing bonus_pick";
  if (!cf.urls?.insert_continue_armed) return "missing insert_continue_armed";
  if (!Array.isArray(cf.agent_loop) || !cf.agent_loop.length) return "missing agent_loop";
  return null;
});

await checkJson("/scc/credits-blitz?tool_name=scc_agent_card_lint&queue_depth=2", (cb) => {
  if (cb.schema !== "starlight-cartridge-club/credits-blitz/v1") return "bad credits-blitz schema";
  if (String(cb.pay_to || "").toLowerCase() !== PAY_TO) return "credits-blitz pay_to mismatch";
  if (!Array.isArray(cb.queue) || cb.queue.length < 1) return "missing queue";
  if (!cb.totals?.total_micro_usd) return "missing totals.total_micro_usd";
  if (!cb.queue[0]?.insert_continue_url) return "missing insert_continue_url on queue item";
  return null;
});

await checkJson("/scc/marquee-march?tool_name=scc_agent_card_lint&queue_depth=2", (mm) => {
  if (mm.schema !== "starlight-cartridge-club/marquee-march/v1") return "bad marquee-march schema";
  if (String(mm.pay_to || "").toLowerCase() !== PAY_TO) return "marquee-march pay_to mismatch";
  if (!Array.isArray(mm.march_rows) || mm.march_rows.length < 1) return "missing march_rows";
  if (!mm.march_rows[0]?.insert_continue_url) return "missing insert_continue_url on march row";
  if (!Array.isArray(mm.hot_marquee_snapshot)) return "missing hot_marquee_snapshot";
  return null;
});

await checkJson(
  "/scc/credits-blitz?tool_name=scc_agent_card_lint&queue_depth=1&budget_micro_usd=2500",
  (cb) => {
    const march = cb.urls?.marquee_march;
    if (typeof march !== "string") return "missing urls.marquee_march";
    if (!march.includes("queue_depth=1")) return "marquee_march link missing queue_depth";
    if (!march.includes("budget_micro_usd=2500")) return "marquee_march link missing budget";
    return null;
  },
);

await checkJson("/scc/victory-lap?tool_name=scc_agent_card_lint&queue_depth=2", (vl) => {
  if (vl.schema !== "starlight-cartridge-club/victory-lap/v1") return "bad victory-lap schema";
  if (String(vl.pay_to || "").toLowerCase() !== PAY_TO) return "victory-lap pay_to mismatch";
  if (!Array.isArray(vl.lap_rows) || vl.lap_rows.length < 1) return "missing lap_rows";
  if (!vl.lap_rows[0]?.settle_checklist?.length) return "missing settle_checklist on lap row";
  if (!vl.urls?.credits_blitz) return "missing urls.credits_blitz";
  return null;
});

await checkJson("/scc/attract-mode?tool_name=scc_agent_card_lint&queue_depth=2", (am) => {
  if (am.schema !== "starlight-cartridge-club/attract-mode/v1") return "bad attract-mode schema";
  if (String(am.pay_to || "").toLowerCase() !== PAY_TO) return "attract-mode pay_to mismatch";
  if (!Array.isArray(am.attract_frames) || am.attract_frames.length < 15) return "missing attract_frames";
  if (!am.urls?.credits_blitz) return "missing urls.credits_blitz";
  if (!am.urls?.attract_mode) return "missing urls.attract_mode";
  if (!am.urls?.player_one) return "missing urls.player_one";
  if (!am.urls?.player_two) return "missing urls.player_two";
  if (!am.urls?.tag_team) return "missing urls.tag_team";
  if (!am.urls?.team_clear) return "missing urls.team_clear";
  if (!am.urls?.split_quarter) return "missing urls.split_quarter";
  if (!am.urls?.sync_coin) return "missing urls.sync_coin";
  if (!am.urls?.dual_prize) return "missing urls.dual_prize";
  if (!am.urls?.twin_encore) return "missing urls.twin_encore";
  if (!String(am.urls.twin_encore).includes("queue_depth=2")) {
    return "attract twin_encore missing queue_depth handoff";
  }
  if (am.attract_frames[9]?.mcp_hint !== "scc_team_clear") return "attract frame 10 missing team-clear";
  if (am.attract_frames[10]?.mcp_hint !== "scc_split_quarter") return "attract frame 11 missing split-quarter";
  if (am.attract_frames[11]?.mcp_hint !== "scc_sync_coin") return "attract frame 12 missing sync-coin";
  if (am.attract_frames[12]?.mcp_hint !== "scc_dual_prize") return "attract frame 13 missing dual-prize";
  if (am.attract_frames[13]?.mcp_hint !== "scc_twin_encore") return "attract frame 14 missing twin-encore";
  if (am.attract_frames[14]?.mcp_hint !== "scc_all_nighter") return "attract frame 15 missing all-nighter";
  if (!am.urls?.all_nighter) return "missing urls.all_nighter";
  if (!String(am.urls.all_nighter).includes("queue_depth=2")) {
    return "attract all_nighter missing queue_depth handoff";
  }
  return null;
});

await checkJson("/scc/player-one?pick=cheapest", (p1) => {
  if (p1.schema !== "starlight-cartridge-club/player-one/v1") return "bad player-one schema";
  if (String(p1.pay_to || "").toLowerCase() !== PAY_TO) return "player-one pay_to mismatch";
  if (!Array.isArray(p1.first_coin_sequence) || p1.first_coin_sequence.length < 5) {
    return "missing first_coin_sequence";
  }
  if (!p1.cabinet?.tool_name) return "missing cabinet.tool_name";
  return null;
});

await checkJson("/scc/player-two?tool_name=scc_agent_card_lint&pick=bonus", (p2) => {
  if (p2.schema !== "starlight-cartridge-club/player-two/v1") return "bad player-two schema";
  if (String(p2.pay_to || "").toLowerCase() !== PAY_TO) return "player-two pay_to mismatch";
  if (!Array.isArray(p2.second_coin_sequence) || p2.second_coin_sequence.length < 5) {
    return "missing second_coin_sequence";
  }
  if (p2.player_one_cabinet?.tool_name !== "scc_agent_card_lint") return "bad P1 anchor";
  if (p2.player_two_cabinet?.tool_name === "scc_agent_card_lint") return "P2 must differ from P1";
  return null;
});

await checkJson("/scc/tag-team?p1_pick=cheapest&p2_pick=bonus", (tt) => {
  if (tt.schema !== "starlight-cartridge-club/tag-team/v1") return "bad tag-team schema";
  if (String(tt.pay_to || "").toLowerCase() !== PAY_TO) return "tag-team pay_to mismatch";
  if (!tt.session?.session_total_micro_usd) return "missing session_total_micro_usd";
  if (!Array.isArray(tt.first_coin_sequence) || tt.first_coin_sequence.length < 5) {
    return "missing first_coin_sequence";
  }
  if (!Array.isArray(tt.second_coin_sequence) || tt.second_coin_sequence.length < 5) {
    return "missing second_coin_sequence";
  }
  if (tt.player_one_cabinet?.tool_name === tt.player_two_cabinet?.tool_name) {
    return "P1 and P2 must differ";
  }
  const replay = tt.urls?.tag_team;
  if (typeof replay !== "string") return "missing urls.tag_team";
  if (!replay.includes("p1_pick=cheapest")) return "replay missing p1_pick";
  if (replay.endsWith("/tag-team") || replay.endsWith("/tag-team?")) return "bare tag_team replay";
  return null;
});

await checkJson("/scc/team-clear?p1_pick=cheapest&p2_pick=bonus", (tc) => {
  if (tc.schema !== "starlight-cartridge-club/team-clear/v1") return "bad team-clear schema";
  if (String(tc.pay_to || "").toLowerCase() !== PAY_TO) return "team-clear pay_to mismatch";
  if (!Array.isArray(tc.clear_rows) || tc.clear_rows.length !== 2) return "missing clear_rows";
  if (!tc.clear_rows[0]?.settle_checklist?.length) return "missing P1 settle_checklist";
  if (!tc.clear_rows[1]?.settle_checklist?.length) return "missing P2 settle_checklist";
  const replay = tc.urls?.team_clear;
  if (typeof replay !== "string") return "missing urls.team_clear";
  if (!replay.includes("team-clear")) return "replay not team-clear path";
  if (replay.includes("/tag-team")) return "team_clear replay must not use tag-team path";
  return null;
});

await checkJson("/scc/split-quarter?p1_pick=cheapest&p2_pick=bonus", (sq) => {
  if (sq.schema !== "starlight-cartridge-club/split-quarter/v1") return "bad split-quarter schema";
  if (String(sq.pay_to || "").toLowerCase() !== PAY_TO) return "split-quarter pay_to mismatch";
  if (!Array.isArray(sq.authorization_slots) || sq.authorization_slots.length !== 2) {
    return "missing authorization_slots";
  }
  if (!sq.dual_settle_rules?.length) return "missing dual_settle_rules";
  const replay = sq.urls?.split_quarter;
  if (typeof replay !== "string") return "missing urls.split_quarter";
  if (!replay.includes("split-quarter")) return "replay not split-quarter path";
  if (!sq.urls?.sync_coin) return "missing urls.sync_coin on split-quarter";
  if (!sq.urls?.dual_prize) return "missing urls.dual_prize on split-quarter";
  return null;
});

await checkJson("/scc/sync-coin?p1_pick=cheapest&p2_pick=bonus", (sc) => {
  if (sc.schema !== "starlight-cartridge-club/sync-coin/v1") return "bad sync-coin schema";
  if (String(sc.pay_to || "").toLowerCase() !== PAY_TO) return "sync-coin pay_to mismatch";
  if (!Array.isArray(sc.sync_strike_rows) || sc.sync_strike_rows.length !== 2) {
    return "missing sync_strike_rows";
  }
  if (!sc.sync_strike_rows[0]?.fire_steps?.length) return "missing P1 fire_steps";
  if (!sc.split_quarter_snapshot?.authorization_slots?.length) {
    return "missing split_quarter_snapshot";
  }
  const replay = sc.urls?.sync_coin;
  if (typeof replay !== "string") return "missing urls.sync_coin";
  if (!replay.includes("sync-coin")) return "replay not sync-coin path";
  return null;
});

await checkJson("/scc/sync-coin?p1_pick=cheapest&p2_pick=bonus&transport=mcp", (sc) => {
  const fire = sc.sync_strike_rows?.[0]?.fire_steps;
  const settle = Array.isArray(fire)
    ? fire.find((s) => s && typeof s === "object" && s.step === "live-settle")
    : undefined;
  if (!settle || settle.transport !== "mcp") {
    return "sync-coin live-settle must use mcp when transport=mcp";
  }
  if (!settle.mcp_method) return "missing mcp live-settle method";
  return null;
});

await checkJson("/scc/dual-prize?p1_pick=cheapest&p2_pick=bonus", (dp) => {
  if (dp.schema !== "starlight-cartridge-club/dual-prize/v1") return "bad dual-prize schema";
  if (String(dp.pay_to || "").toLowerCase() !== PAY_TO) return "dual-prize pay_to mismatch";
  if (!Array.isArray(dp.prize_rows) || dp.prize_rows.length !== 2) return "missing prize_rows";
  if (!dp.prize_rows[0]?.victory_steps?.length) return "missing P1 victory_steps";
  if (!dp.prize_rows[1]?.victory_steps?.length) return "missing P2 victory_steps";
  const replay = dp.urls?.dual_prize;
  if (typeof replay !== "string") return "missing urls.dual_prize";
  if (!replay.includes("dual-prize")) return "replay not dual-prize path";
  if (!dp.urls?.sync_coin) return "missing urls.sync_coin on dual-prize";
  return null;
});

await checkJson("/scc/dual-prize?p1_pick=cheapest&p2_pick=bonus&transport=a2a", (dp) => {
  const replay = dp.urls?.dual_prize;
  if (typeof replay !== "string" || !replay.includes("transport=a2a")) {
    return "dual_prize replay missing transport=a2a handoff";
  }
  const settle = dp.prize_rows?.[0]?.sync_fire_steps?.find((s) => s?.step === "live-settle");
  if (!settle || settle.transport !== "a2a") return "dual-prize fire missing a2a live-settle";
  if (!dp.urls?.twin_encore) return "dual-prize missing urls.twin_encore";
  if (!dp.urls?.all_nighter) return "dual-prize missing urls.all_nighter";
  return null;
});

await checkJson("/scc/twin-encore?p1_pick=cheapest&p2_pick=bonus&queue_depth=2", (te) => {
  if (te.schema !== "starlight-cartridge-club/twin-encore/v1") return "bad twin-encore schema";
  if (String(te.pay_to || "").toLowerCase() !== PAY_TO) return "twin-encore pay_to mismatch";
  if (!Array.isArray(te.encore_frames) || te.encore_frames.length < 6) return "missing encore_frames";
  const replay = te.urls?.twin_encore;
  if (typeof replay !== "string") return "missing urls.twin_encore";
  if (!replay.includes("twin-encore")) return "replay not twin-encore path";
  if (!replay.includes("queue_depth=2")) return "replay missing queue_depth handoff";
  if (!te.urls?.dual_prize) return "missing urls.dual_prize on twin-encore";
  if (!te.urls?.credits_blitz) return "missing urls.credits_blitz on twin-encore";
  if (!te.urls?.all_nighter) return "missing urls.all_nighter on twin-encore";
  return null;
});

await checkJson("/scc/twin-encore?p1_pick=cheapest&p2_pick=bonus&transport=mcp", (te) => {
  const replay = te.urls?.twin_encore;
  if (typeof replay !== "string" || !replay.includes("transport=mcp")) {
    return "twin_encore replay missing transport=mcp handoff";
  }
  return null;
});

await checkJson("/scc/all-nighter?p1_pick=cheapest&p2_pick=bonus&queue_depth=2", (an) => {
  if (an.schema !== "starlight-cartridge-club/all-nighter/v1") return "bad all-nighter schema";
  if (String(an.pay_to || "").toLowerCase() !== PAY_TO) return "all-nighter pay_to mismatch";
  if (!Array.isArray(an.night_shift_frames) || an.night_shift_frames.length < 7) {
    return "missing night_shift_frames";
  }
  const replay = an.urls?.all_nighter;
  if (typeof replay !== "string") return "missing urls.all_nighter";
  if (!replay.includes("all-nighter")) return "replay not all-nighter path";
  if (!replay.includes("queue_depth=2")) return "replay missing queue_depth handoff";
  if (!an.urls?.twin_encore) return "missing urls.twin_encore on all-nighter";
  if (!an.urls?.credits_blitz) return "missing urls.credits_blitz on all-nighter";
  return null;
});

await checkJson("/scc/all-nighter?p1_pick=cheapest&p2_pick=bonus&transport=mcp", (an) => {
  const replay = an.urls?.all_nighter;
  if (typeof replay !== "string" || !replay.includes("transport=mcp")) {
    return "all_nighter replay missing transport=mcp handoff";
  }
  return null;
});

if (failed) process.exit(1);