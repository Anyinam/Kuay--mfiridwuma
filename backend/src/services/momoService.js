function validateCommission(rate) {
  if (rate < 0.05 || rate > 0.10) throw new Error("Commission must be between 5% and 10%");
  return rate;
}

async function escrowAndPayout({ buyerId, amountGHS, farmerMomoNumber, commissionRate }) {
  validateCommission(commissionRate);
  if (!buyerId || !amountGHS || !farmerMomoNumber) throw new Error("Buyer, amount, and farmer wallet are required.");
  throw new Error("Mobile Money provider integration is not implemented; no funds were moved.");
}

module.exports = { escrowAndPayout, validateCommission };
