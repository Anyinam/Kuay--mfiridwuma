import assert from "node:assert/strict";
import test from "node:test";
import { marketPriceForDistrict, marketPricesForDistrict, type MarketPrice } from "@circular/shared";

const districtPrice: MarketPrice = {
  cropType: "Maize",
  district: "Nsawam",
  scope: "district",
  farmGatePriceGHS: 10,
  marketPriceGHS: 11,
  updatedAt: "2026-12-26T00:00:00.000Z"
};

const nationalPrice: MarketPrice = {
  cropType: "Maize",
  district: "National",
  scope: "national",
  farmGatePriceGHS: 9,
  marketPriceGHS: 10,
  updatedAt: "2026-12-26T00:00:00.000Z"
};

test("district prices take precedence over the national fallback", () => {
  assert.equal(marketPriceForDistrict([nationalPrice, districtPrice], "Maize", "nsawam"), districtPrice);
});

test("national price is returned only when no district price exists", () => {
  assert.equal(marketPriceForDistrict([nationalPrice], "Maize", "Ho"), nationalPrice);
  assert.deepEqual(marketPricesForDistrict([districtPrice, nationalPrice], "Ho"), [nationalPrice]);
});
