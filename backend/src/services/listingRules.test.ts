import assert from "node:assert/strict";
import { test } from "node:test";
import type { Farmer, HarvestBatch } from "@circular/shared";
import { createBatchId, isFarmerAssignedToAgent, isMarketplaceVisible } from "./listingRules.js";

test("new batch IDs are unique, server-style identifiers", () => {
  const ids = new Set(Array.from({ length: 100 }, createBatchId));
  assert.equal(ids.size, 100);
  assert.ok([...ids].every((id) => /^CAM-[0-9A-F-]{36}$/.test(id)));
});

test("marketplace visibility keeps legacy batches and only approved reviewed batches", () => {
  const batch = { batchId: "batch-1" } as HarvestBatch;
  assert.equal(isMarketplaceVisible(batch), true);
  assert.equal(isMarketplaceVisible({ ...batch, listingReviewStatus: "Approved" }), true);
  assert.equal(isMarketplaceVisible({ ...batch, listingReviewStatus: "Pending" }), false);
  assert.equal(isMarketplaceVisible({ ...batch, listingReviewStatus: "Rejected" }), false);
});

test("agent access follows the farmer's current assignment", () => {
  const farmer = { id: "farmer-1", registeredByAgentId: "agent-1" } as Farmer;
  assert.equal(isFarmerAssignedToAgent(farmer, "agent-1"), true);
  assert.equal(isFarmerAssignedToAgent(farmer, "agent-2"), false);
});
