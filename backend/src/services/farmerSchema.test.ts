import assert from "node:assert/strict";
import { test } from "node:test";
import { farmerSchema } from "@circular/shared";

function farmer(phoneNumber: string) {
  return farmerSchema.safeParse({
    id: "farmer-1",
    fullName: "Test Farmer",
    phoneNumber,
    preferredLanguage: "twi",
    region: "Eastern",
    district: "Nsawam",
    community: "Chinto",
    momoNetwork: "MTN",
    momoNumber: "0550000000",
    onboardingChannel: "self-app",
    createdAt: new Date().toISOString()
  });
}

test("accepts verified international and legacy local farmer phone formats", () => {
  assert.equal(farmer("+393331234567").success, true);
  assert.equal(farmer("+233501234567").success, true);
  assert.equal(farmer("0551234567").success, true);
});

test("rejects phone numbers outside international or supported local formats", () => {
  assert.equal(farmer("+0123456789").success, false);
  assert.equal(farmer("not-a-phone-number").success, false);
});
