import { createServer } from "node:http";
import { getConfig } from "./config.ts";
import { getPersistedKey } from "./keystore.ts";
import { handleRequest } from "./router.ts";

const config = getConfig();
const edKey = getPersistedKey("ed25519");

const server = createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        error: "INTERNAL_SERVER_ERROR",
        message: (err as Error).message,
      }),
    );
  });
});

server.listen(config.port, () => {
  console.log(
    `[Starlight Cartridge Club] v${config.version} listening on http://127.0.0.1:${config.port}`,
  );
  console.log(
    `  Rail: ${config.network} USDC | payTo: ${config.payTo} | facilitator: ${config.facilitatorKind}`,
  );
  console.log(`  Room #402 Ed25519 keyId: ${edKey.keyId} (${edKey.source})`);
});
