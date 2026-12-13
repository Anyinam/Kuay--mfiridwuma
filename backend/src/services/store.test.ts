import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { HarvestBatch, Order } from "@circular/shared";

test("accepted orders reserve stock, and cancellation releases it", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "circular-store-test-"));
  process.env.DATA_FILE = path.join(directory, "store.json");
  process.env.STORAGE_DRIVER = "json";
  t.after(async () => rm(directory, { recursive: true, force: true }));

  const { insertRecord, transitionOrder } = await import("./store.js");
  const batch: HarvestBatch = {
    batchId: "batch-1",
    farmerId: "farmer-1",
    farmPlotId: "plot-1",
    cropType: "Maize",
    weightKg: 100,
    moistureContentPercent: 0,
    qualityGrade: "Local-Market",
    status: "Harvested",
    availabilityMode: "HUB_STOCKED",
    timestamp: new Date().toISOString()
  };
  const makeOrder = (id: string, quantityKg: number): Order => ({
    id,
    buyerId: `buyer-${id}`,
    batchIds: [batch.batchId],
    allocations: [{ batchId: batch.batchId, quantityKg }],
    quantityKg,
    totalWeightKg: quantityKg,
    pricePerKgGHS: 1,
    commissionRate: 0.05,
    totalAmountGHS: quantityKg,
    paymentStatus: "Pending",
    fulfillmentStatus: "Requested",
    deliveryStatus: "Preparing"
  });

  await insertRecord("batches", batch);
  await insertRecord("orders", makeOrder("first", 70));
  assert.ok("order" in await transitionOrder("first", "Accepted"));

  await insertRecord("orders", makeOrder("second", 40));
  assert.deepEqual(await transitionOrder("second", "Accepted"), {
    error: "insufficient_supply",
    batchId: batch.batchId
  });

  assert.ok("order" in await transitionOrder("first", "Cancelled", "Crop shortfall"));
  assert.ok("order" in await transitionOrder("second", "Accepted"));
});
