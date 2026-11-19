function allocateCircularProcessing(batches) {
  const eligible = batches.filter((batch) => batch.qualityGrade === "Export-Grade");
  const processingCount = Math.ceil(eligible.length * 0.20);
  const processingBatches = eligible.slice(0, processingCount).map((batch) => ({ ...batch, status: "Processed" }));
  const organicFertilizerBags = Number((eligible.reduce((sum, batch) => sum + batch.weightKg, 0) * 0.03).toFixed(1));
  return { processingBatches, organicFertilizerBags };
}

module.exports = { allocateCircularProcessing };
