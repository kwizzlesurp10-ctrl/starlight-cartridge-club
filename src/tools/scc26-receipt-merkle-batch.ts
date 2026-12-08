import { createHash } from "node:crypto";
import { canonicalJson } from "./canonical.ts";

export interface ReceiptItem {
  network: string;
  txHash: string;
  amountMicroUsd: string | number;
  payTo: string;
  settledAt: string;
}

export interface ReceiptMerkleBatchInput {
  receipts: ReceiptItem[];
  hashAlgorithm?: "sha256";
  includeInclusionProofs?: boolean;
}

export interface MerkleSibling {
  position: "left" | "right";
  hash: string;
}

export interface InclusionProof {
  leafIndex: number;
  network: string;
  txHash: string;
  leafHash: string;
  siblings: MerkleSibling[];
}

function hashLeaf(canonicalLeaf: string): Buffer {
  return createHash("sha256")
    .update(Buffer.concat([Buffer.from([0x00]), Buffer.from(canonicalLeaf, "utf8")]))
    .digest();
}

function hashNode(left: Buffer, right: Buffer): Buffer {
  return createHash("sha256")
    .update(Buffer.concat([Buffer.from([0x01]), left, right]))
    .digest();
}

export function verifyMerkleInclusionProof(
  leafHashHex: string,
  siblings: MerkleSibling[],
  expectedRootHex: string,
): boolean {
  let current: Buffer = Buffer.from(leafHashHex.replace(/^0x/, ""), "hex");
  for (const sib of siblings) {
    const sibBuf = Buffer.from(sib.hash.replace(/^0x/, ""), "hex");
    current = sib.position === "left" ? hashNode(sibBuf, current) : hashNode(current, sibBuf);
  }
  return `0x${current.toString("hex")}` === expectedRootHex.toLowerCase();
}

export function runReceiptMerkleBatch(
  input: ReceiptMerkleBatchInput,
): Record<string, unknown> {
  const includeProofs = input.includeInclusionProofs ?? true;
  const seen = new Set<string>();
  const uniqueReceipts: ReceiptItem[] = [];
  let duplicatesSkipped = 0;

  for (const r of input.receipts) {
    const key = `${String(r.network).trim().toLowerCase()}::${String(r.txHash).trim().toLowerCase()}`;
    if (seen.has(key)) {
      duplicatesSkipped++;
      continue;
    }
    seen.add(key);
    uniqueReceipts.push({
      network: String(r.network).trim(),
      txHash: String(r.txHash).trim(),
      amountMicroUsd: String(r.amountMicroUsd).trim(),
      payTo: String(r.payTo).trim(),
      settledAt: String(r.settledAt).trim(),
    });
  }

  let totalSettled = 0n;
  for (const r of uniqueReceipts) {
    const amt = BigInt(String(r.amountMicroUsd).replace(/[^0-9]/g, "") || "0");
    totalSettled += amt;
  }

  if (uniqueReceipts.length === 0) {
    const emptyRoot = `0x${createHash("sha256").update("scc:empty-merkle-batch").digest("hex")}`;
    return {
      merkleRoot: emptyRoot,
      leafCount: 0,
      duplicatesSkipped,
      totalSettledMicroUsd: "0",
      ...(includeProofs ? { inclusionProofs: [] } : {}),
    };
  }

  const leaves = uniqueReceipts.map((r) => hashLeaf(canonicalJson(r)));
  const layers: Buffer[][] = [leaves];

  while (layers[layers.length - 1].length > 1) {
    const prev = layers[layers.length - 1];
    const next: Buffer[] = [];
    for (let i = 0; i < prev.length; i += 2) {
      const left = prev[i];
      const right = i + 1 < prev.length ? prev[i + 1] : prev[i];
      next.push(hashNode(left, right));
    }
    layers.push(next);
  }

  const merkleRoot = `0x${layers[layers.length - 1][0].toString("hex")}`;

  const result: Record<string, unknown> = {
    merkleRoot,
    leafCount: uniqueReceipts.length,
    duplicatesSkipped,
    totalSettledMicroUsd: totalSettled.toString(),
  };

  if (includeProofs) {
    const inclusionProofs: InclusionProof[] = uniqueReceipts.map((r, leafIdx) => {
      const siblings: MerkleSibling[] = [];
      let idx = leafIdx;
      for (let level = 0; level < layers.length - 1; level++) {
        const layer = layers[level];
        const isRight = idx % 2 === 1;
        const sibIdx = isRight ? idx - 1 : idx + 1 < layer.length ? idx + 1 : idx;
        siblings.push({
          position: isRight ? "left" : "right",
          hash: `0x${layer[sibIdx].toString("hex")}`,
        });
        idx = Math.floor(idx / 2);
      }
      return {
        leafIndex: leafIdx,
        network: r.network,
        txHash: r.txHash,
        leafHash: `0x${leaves[leafIdx].toString("hex")}`,
        siblings,
      };
    });
    result.inclusionProofs = inclusionProofs;
  }

  return result;
}
