import assert from "node:assert/strict";
import { test } from "node:test";
import type { Order } from "@circular/shared";
import { buyerTierForQuantity, reservedQuantityForBatch } from "./orderRules.js";

function order(
  id: string,
  fulfillmentStatus: Order["fulfillmentStatus"],
  quantityKg?: number,
  allocations?: Order["allocations"]
): Order {
  return {
    id,
    buyerId: "buyer",
    batchIds: ["batch-1"],
    totalWeightKg: quantityKg || 0,
    pricePerKgGHS: 1,
    commissionRate: 0.05,
    totalAmountGHS: quantityKg || 0,
    quantityKg,
    allocations,
    paymentStatus: "Pending",
    fulfillmentStatus,
    deliveryStatus: "Preparing"
  };
}

test("classifies the stated buyer quantity bands and flags the gap for review", () => {
  assert.equal(buyerTierForQuantity(15), "SMALL_ORDER");
  assert.equal(buyerTierForQuantity(200), "SMALL_ORDER");
  assert.equal(buyerTierForQuantity(201), "MANUAL_REVIEW");
  assert.equal(buyerTierForQuantity(999), "MANUAL_REVIEW");
  assert.equal(buyerTierForQuantity(1000), "COMMERCIAL");
});

test("counts only accepted partial allocations as reserved", () => {
  const orders = [
    order("accepted", "Accepted", 40, [{ batchId: "batch-1", quantityKg: 40 }]),
    order("requested", "Requested", 30, [{ batchId: "batch-1", quantityKg: 30 }]),
    order("rejected", "Rejected", 20, [{ batchId: "batch-1", quantityKg: 20 }])
  ];

  assert.equal(reservedQuantityForBatch("batch-1", 100, orders), 40);
  assert.equal(reservedQuantityForBatch("batch-1", 100, orders, "accepted"), 0);
});

test("treats accepted legacy orders without quantities as full-batch reservations", () => {
  assert.equal(reservedQuantityForBatch("batch-1", 100, [order("legacy", "Accepted")]), 100);
});
