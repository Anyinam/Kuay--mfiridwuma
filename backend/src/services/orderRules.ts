import type { BuyerTier, Order } from "@circular/shared";

export function buyerTierForQuantity(quantityKg: number): BuyerTier {
  if (quantityKg <= 200) return "SMALL_ORDER";
  if (quantityKg < 1000) return "MANUAL_REVIEW";
  return "COMMERCIAL";
}

export function allocatedQuantity(order: Order, batchId: string, batchWeightKg: number): number {
  const allocation = order.allocations?.find((item) => item.batchId === batchId);
  if (allocation) return allocation.quantityKg;
  if (order.batchIds.length === 1 && typeof order.quantityKg === "number") return order.quantityKg;
  return order.batchIds.includes(batchId) ? batchWeightKg : 0;
}

export function reservedQuantityForBatch(
  batchId: string,
  batchWeightKg: number,
  orders: Order[],
  excludeOrderId?: string
): number {
  return orders
    .filter((order) => order.id !== excludeOrderId && order.fulfillmentStatus === "Accepted")
    .reduce((sum, order) => sum + allocatedQuantity(order, batchId, batchWeightKg), 0);
}
