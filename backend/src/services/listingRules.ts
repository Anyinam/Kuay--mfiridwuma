import { randomUUID } from "node:crypto";
import type { Farmer, HarvestBatch } from "@circular/shared";

export function isFarmerAssignedToAgent(farmer: Farmer, agentUid: string): boolean {
  return farmer.registeredByAgentId === agentUid;
}

export function isMarketplaceVisible(batch: HarvestBatch): boolean {
  return batch.listingReviewStatus === undefined || batch.listingReviewStatus === "Approved";
}

export function createBatchId(): string {
  return `CAM-${randomUUID().toUpperCase()}`;
}
