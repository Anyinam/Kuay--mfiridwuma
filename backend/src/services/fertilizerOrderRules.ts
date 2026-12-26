import type { CircularFertilizerOrder } from "@circular/shared";

export function isValidFertilizerStatusTransition(
  current: CircularFertilizerOrder["status"],
  next: CircularFertilizerOrder["status"]
): boolean {
  return (current === "Pending" && next === "Approved")
    || (current === "Approved" && next === "Dispatched")
    || (current === "Dispatched" && next === "Delivered");
}
