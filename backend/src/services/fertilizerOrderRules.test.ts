import assert from "node:assert/strict";
import test from "node:test";
import { isValidFertilizerStatusTransition } from "./fertilizerOrderRules";

test("fertilizer requests advance through confirmation, dispatch, and receipt", () => {
  assert.equal(isValidFertilizerStatusTransition("Pending", "Approved"), true);
  assert.equal(isValidFertilizerStatusTransition("Approved", "Dispatched"), true);
  assert.equal(isValidFertilizerStatusTransition("Dispatched", "Delivered"), true);
});

test("fertilizer requests cannot skip, repeat, or reverse a status", () => {
  assert.equal(isValidFertilizerStatusTransition("Pending", "Dispatched"), false);
  assert.equal(isValidFertilizerStatusTransition("Approved", "Delivered"), false);
  assert.equal(isValidFertilizerStatusTransition("Delivered", "Approved"), false);
});
