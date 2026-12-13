import { randomUUID } from "node:crypto";
import { Router } from "express";
import {
  farmerSchema,
  farmPlotSchema,
  harvestBatchSchema,
  type Farmer,
  type FarmPlot,
  type HarvestBatch,
  type MarketPrice,
  type Order,
  type CircularFertilizerOrder,
  type WeatherAdvisory
} from "@circular/shared";
import { SUPPORTED_CROPS } from "@circular/shared";
import { authenticate, allowRoles } from "../middleware/auth";
import {
  findRecord,
  insertRecord,
  listRecords,
  newId,
  transitionOrder,
  updateRecordBy,
  upsertRecord
} from "../services/store";
import { buyerTierForQuantity, reservedQuantityForBatch } from "../services/orderRules";

export const apiRouter = Router();

function parseOrRespond<T>(
  schema: { safeParse: (input: unknown) => { success: boolean; data?: T; error?: { flatten: () => unknown } } },
  input: unknown,
  res: import("express").Response
): T | undefined {
  const result = schema.safeParse(input);
  if (!result.success) {
    res.status(400).json({ error: "Invalid request", details: result.error?.flatten() });
    return undefined;
  }
  return result.data;
}

function requirePriceAdmin(req: import("express").Request, res: import("express").Response): boolean {
  if (req.user?.role !== "admin") {
    res.status(403).json({ error: "Administrator access is required." });
    return false;
  }
  return true;
}

apiRouter.get("/farmers", (req, res, next) => {
  if (req.query.public === "true" && !req.header("authorization")) return next();
  return authenticate(req, res, next);
}, async (req, res) => {
  const farmers = await listRecords<Farmer>("farmers");
  const phone = typeof req.query.phone === "string" ? req.query.phone : undefined;
  const isPublicRequest = req.query.public === "true" && !req.user;
  if (isPublicRequest) {
    res.json(farmers.map(({ phoneNumber: _phone, momoNumber: _momo, authUid: _authUid, registeredByAgentId: _agentId, ...publicProfile }) => publicProfile));
    return;
  }
  if (!req.user) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }
  if (req.query.public === "true") {
    res.json(farmers.map(({ phoneNumber: _phone, momoNumber: _momo, authUid: _authUid, registeredByAgentId: _agentId, ...publicProfile }) => publicProfile));
    return;
  }
  if (req.user?.role === "farmer") {
    const ownFarmer = farmers.find((farmer) => farmer.authUid === req.user!.uid || farmer.id === req.user!.uid);
    if (phone && ownFarmer?.phoneNumber !== phone) {
      res.status(403).json({ error: "You can only view your own farmer profile." });
      return;
    }
    res.json(ownFarmer ? [ownFarmer] : []);
    return;
  }
  if (!["agent", "admin"].includes(String(req.user.role))) {
    res.status(403).json({ error: "Private farmer records are restricted to field agents and administrators." });
    return;
  }
  if (phone) {
    res.json(farmers.filter((farmer) => farmer.phoneNumber === phone));
    return;
  }
  res.json(farmers);
});

apiRouter.post("/farmers", authenticate, async (req, res) => {
  if (!req.user || !["agent", "admin", "farmer"].includes(String(req.user.role))) {
    res.status(403).json({ error: "Farmer or field-agent access is required." });
    return;
  }
  const farmer = parseOrRespond(farmerSchema, req.body, res);
  if (!farmer) return;
  if (req.user.role === "farmer" && (farmer.id !== req.user.uid || farmer.phoneNumber !== req.user.phone_number)) {
    res.status(403).json({ error: "You can only create your own verified farmer profile." });
    return;
  }
  if (req.user.role === "agent") farmer.registeredByAgentId = req.user.uid;
  const farmers = await listRecords<Farmer>("farmers");
  const existing = farmers.find((item) => item.phoneNumber === farmer.phoneNumber);
  if (existing) {
    res.status(409).json({ error: "A farmer with this phone number is already registered.", farmer: existing });
    return;
  }
  await insertRecord("farmers", farmer);
  res.status(201).json(farmer);
});

apiRouter.get("/plots", authenticate, async (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }
  if (!["farmer", "buyer", "agent", "admin"].includes(String(req.user.role))) {
    res.status(403).json({ error: "Your account cannot view farm plots." });
    return;
  }
  const plots = await listRecords<FarmPlot>("plots");
  const farmerId = typeof req.query.farmerId === "string" ? req.query.farmerId : undefined;
  if (req.user.role === "farmer") {
    const ownFarmer = (await listRecords<Farmer>("farmers")).find((farmer) => farmer.authUid === req.user!.uid || farmer.id === req.user!.uid);
    res.json(ownFarmer ? plots.filter((plot) => plot.farmerId === ownFarmer.id) : []);
    return;
  }
  if (req.user.role === "buyer") {
    const availableBatchIds = new Set((await listRecords<HarvestBatch>("batches"))
      .filter((batch) => ["Forecasted", "Harvested"].includes(batch.status)).map((batch) => batch.farmPlotId));
    res.json(plots.filter((plot) => availableBatchIds.has(plot.id)));
    return;
  }
  res.json(farmerId ? plots.filter((plot) => plot.farmerId === farmerId) : plots);
});

apiRouter.post("/plots", authenticate, async (req, res) => {
  if (!req.user || !["agent", "admin", "farmer"].includes(String(req.user.role))) {
    res.status(403).json({ error: "Farmer or field-agent access is required." });
    return;
  }
  const plot = parseOrRespond(farmPlotSchema, req.body, res);
  if (!plot) return;
  const plotFarmer = await findRecord<Farmer>("farmers", plot.farmerId);
  if (!plotFarmer) {
    res.status(404).json({ error: "Farmer not found." });
    return;
  }
  if (req.user.role === "farmer" && plotFarmer.authUid !== req.user.uid && plotFarmer.id !== req.user.uid) {
    res.status(403).json({ error: "You can only add plots to your own profile." });
    return;
  }
  await insertRecord("plots", plot);
  res.status(201).json(plot);
});

apiRouter.get("/batches", authenticate, async (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }
  if (!["farmer", "buyer", "agent", "admin"].includes(String(req.user.role))) {
    res.status(403).json({ error: "Your account cannot view supply batches." });
    return;
  }
  let batches = await listRecords<HarvestBatch>("batches");
  const { farmerId, cropType, district, status } = req.query;
  if (req.user.role === "farmer") {
    const ownFarmer = (await listRecords<Farmer>("farmers")).find((farmer) => farmer.authUid === req.user!.uid || farmer.id === req.user!.uid);
    batches = ownFarmer ? batches.filter((batch) => batch.farmerId === ownFarmer.id) : [];
  }
  else if (req.user.role === "buyer") batches = batches.filter((batch) => ["Forecasted", "Harvested"].includes(batch.status));
  if (typeof farmerId === "string" && ["agent", "admin"].includes(String(req.user.role))) batches = batches.filter((batch) => batch.farmerId === farmerId);
  if (typeof cropType === "string") batches = batches.filter((batch) => batch.cropType === cropType);
  if (typeof status === "string") batches = batches.filter((batch) => batch.status === status);
  if (typeof district === "string") {
    const farmers = await listRecords<Farmer>("farmers");
    const districtFarmerIds = new Set(farmers.filter((farmer) => farmer.district === district).map((farmer) => farmer.id));
    batches = batches.filter((batch) => districtFarmerIds.has(batch.farmerId));
  }
  const orders = await listRecords<Order>("orders");
  const batchesWithAvailability = batches.map((batch) => {
    const reservedKg = reservedQuantityForBatch(batch.batchId, batch.weightKg, orders);
    return {
      ...batch,
      availabilityMode: batch.availabilityMode || (batch.status === "Forecasted" ? "PRE_HARVEST" : "HUB_STOCKED"),
      reservedKg,
      availableKg: Math.max(0, batch.weightKg - reservedKg)
    };
  });
  res.json(batchesWithAvailability);
});

apiRouter.post("/batches", authenticate, async (req, res) => {
  if (!req.user || !["agent", "admin", "farmer"].includes(String(req.user.role))) {
    res.status(403).json({ error: "A registered farmer or field agent is required to list produce." });
    return;
  }
  const input = {
    ...req.body,
    batchId: req.body.batchId || `CAM-${randomUUID().slice(0, 8).toUpperCase()}`,
    timestamp: req.body.timestamp || new Date().toISOString()
  };
  const batch = parseOrRespond(harvestBatchSchema, input, res);
  if (!batch) return;
  batch.availabilityMode ||= batch.status === "Forecasted" ? "PRE_HARVEST" : "HUB_STOCKED";
  if (
    (batch.availabilityMode === "PRE_HARVEST" && batch.status !== "Forecasted") ||
    (batch.availabilityMode === "HUB_STOCKED" && batch.status !== "Harvested")
  ) {
    res.status(400).json({ error: "Pre-harvest listings must be forecasted; hub-stocked listings must be harvested." });
    return;
  }
  if (req.user.role === "agent") batch.verifiedByAgentId = req.user.uid;
  if (req.user.role === "farmer") {
    const ownFarmer = (await listRecords<Farmer>("farmers")).find((farmer) => farmer.authUid === req.user!.uid || farmer.id === req.user!.uid);
    if (!ownFarmer || batch.farmerId !== ownFarmer.id) {
      res.status(403).json({ error: "You can only publish a batch for your own farm." });
      return;
    }
    if (!["Forecasted", "Harvested"].includes(batch.status)) {
      res.status(400).json({ error: "Farmers can only create forecasted or harvested listings." });
      return;
    }
    batch.verifiedByAgentId = undefined;
  }
  if (!(await findRecord<Farmer>("farmers", batch.farmerId))) {
    res.status(404).json({ error: "Farmer not found." });
    return;
  }
  const plot = await findRecord<FarmPlot>("plots", batch.farmPlotId);
  if (!plot) {
    res.status(404).json({ error: "Farm plot not found." });
    return;
  }
  if (plot.farmerId !== batch.farmerId) {
    res.status(400).json({ error: "The selected farm plot does not belong to this farmer." });
    return;
  }
  if (batch.availabilityMode === "PRE_HARVEST") {
    const expectedHarvestDate = Date.parse(plot.expectedHarvestDate);
    if (!Number.isFinite(expectedHarvestDate) || expectedHarvestDate <= Date.now()) {
      res.status(400).json({ error: "A pre-harvest forecast requires a future expected harvest date on its farm plot." });
      return;
    }
  }
  await insertRecord("batches", batch);
  res.status(201).json(batch);
});

apiRouter.get("/batches/:batchId/traceability", authenticate, async (req, res) => {
  if (!req.user || !["buyer", "farmer", "agent", "admin"].includes(String(req.user.role))) {
    res.status(401).json({ error: "Sign in is required to view batch traceability." });
    return;
  }
  const batch = (await listRecords<HarvestBatch>("batches")).find((item) => item.batchId === req.params.batchId);
  if (!batch) {
    res.status(404).json({ error: "Batch not found." });
    return;
  }
  const [farmer, plot] = await Promise.all([
    findRecord<Farmer>("farmers", batch.farmerId),
    findRecord<FarmPlot>("plots", batch.farmPlotId)
  ]);
  if (!farmer) {
    res.status(404).json({ error: "Farmer provenance record not found." });
    return;
  }
  if (req.user.role === "farmer" && farmer.authUid !== req.user.uid && farmer.id !== req.user.uid) {
    res.status(403).json({ error: "You can only view your own batch provenance." });
    return;
  }
  if (req.user.role === "buyer" && !["Forecasted", "Harvested"].includes(batch.status)) {
    const orders = await listRecords<Order>("orders");
    const hasOrder = orders.some((order) => order.buyerId === req.user!.uid && order.batchIds.includes(batch.batchId));
    if (!hasOrder) {
      res.status(404).json({ error: "Batch traceability is not available to this buyer." });
      return;
    }
  }
  const { phoneNumber: _phone, momoNumber: _momo, authUid: _authUid, registeredByAgentId: _agentId, ...publicFarmer } = farmer;
  res.json({ batch, farmer: publicFarmer, plot });
});

apiRouter.get("/market/prices", async (req, res) => {
  let prices = await listRecords<MarketPrice & { id: string }>("prices");
  if (typeof req.query.district === "string") prices = prices.filter((price) => price.district === req.query.district);
  if (typeof req.query.cropType === "string") prices = prices.filter((price) => price.cropType === req.query.cropType);
  res.json(prices);
});

apiRouter.put("/market/prices", authenticate, async (req, res) => {
  if (!requirePriceAdmin(req, res)) return;
  const input = req.body as Partial<MarketPrice>;
  if (
    !SUPPORTED_CROPS.includes(input.cropType as (typeof SUPPORTED_CROPS)[number]) ||
    typeof input.district !== "string" || !input.district.trim() ||
    typeof input.farmGatePriceGHS !== "number" || input.farmGatePriceGHS <= 0 ||
    typeof input.marketPriceGHS !== "number" || input.marketPriceGHS <= 0
  ) {
    res.status(400).json({ error: "Provide cropType, district and positive farm-gate and market prices." });
    return;
  }
  const price = {
    id: `${input.cropType}_${input.district}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    cropType: input.cropType as MarketPrice["cropType"],
    district: input.district.trim(),
    farmGatePriceGHS: input.farmGatePriceGHS,
    marketPriceGHS: input.marketPriceGHS,
    updatedAt: new Date().toISOString()
  };
  await upsertRecord("prices", (item) => item.id === price.id, price);
  res.json(price);
});

apiRouter.get("/orders", authenticate, async (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }
  let orders = await listRecords<Order & { buyerName?: string; createdAt: string }>("orders");
  if (req.user.role === "buyer") {
    orders = orders.filter((order) => order.buyerId === req.user!.uid);
  } else if (req.user.role === "farmer") {
    const farmerBatches = await listRecords<HarvestBatch>("batches");
    const ownFarmer = (await listRecords<Farmer>("farmers")).find((farmer) => farmer.authUid === req.user!.uid || farmer.id === req.user!.uid);
    const batchIds = new Set(farmerBatches.filter((batch) => batch.farmerId === ownFarmer?.id).map((batch) => batch.batchId));
    orders = orders.filter((order) => order.batchIds.some((batchId) => batchIds.has(batchId)));
  } else if (req.user.role !== "admin") {
    res.status(403).json({ error: "Only buyers, farmers, or administrators can view orders." });
    return;
  } else if (req.query.buyerId) orders = orders.filter((order) => order.buyerId === req.query.buyerId);
  res.json(orders);
});

apiRouter.post("/orders", authenticate, async (req, res) => {
  if (!req.user || req.user.role !== "buyer") {
    res.status(403).json({ error: "A registered buyer account is required to request supply." });
    return;
  }
  const { buyerName, batchIds, quantityKg, fulfillmentOption, deliveryZone, preHarvestTermsAccepted } = req.body as {
    buyerId?: string;
    buyerName?: string;
    batchIds?: string[];
    quantityKg?: number;
    fulfillmentOption?: string;
    deliveryZone?: string;
    preHarvestTermsAccepted?: boolean;
  };
  if (!Array.isArray(batchIds) || batchIds.length === 0) {
    res.status(400).json({ error: "Provide at least one batchId." });
    return;
  }
  if (new Set(batchIds).size !== batchIds.length) {
    res.status(400).json({ error: "A batch can only appear once in an order." });
    return;
  }
  const batches = await listRecords<HarvestBatch>("batches");
  const selected = batchIds.map((id) => batches.find((batch) => batch.batchId === id));
  if (selected.some((batch) => !batch)) {
    res.status(404).json({ error: "One or more selected batches were not found." });
    return;
  }
  const unavailableHarvest = (selected as HarvestBatch[]).find((batch) =>
    batch.status !== "Forecasted" && batch.status !== "Harvested"
  );
  if (unavailableHarvest) {
    res.status(409).json({ error: `Batch ${unavailableHarvest.batchId} is not available for a buyer order.` });
    return;
  }
  const marketPrices = await listRecords<MarketPrice & { id: string }>("prices");
  const batchRecords = selected as HarvestBatch[];
  if (quantityKg !== undefined && (batchIds.length !== 1 || typeof quantityKg !== "number" || !Number.isFinite(quantityKg) || quantityKg <= 0)) {
    res.status(400).json({ error: "Provide a positive quantity for a single-batch order." });
    return;
  }
  const allocations = batchRecords.map((batch) => ({
    batchId: batch.batchId,
    quantityKg: quantityKg === undefined ? batch.weightKg : quantityKg
  }));
  const totalWeightKg = allocations.reduce((sum, allocation) => sum + allocation.quantityKg, 0);
  if (totalWeightKg < 15) {
    res.status(400).json({ error: "The minimum buyer order is 15 kg." });
    return;
  }
  const buyerTier = buyerTierForQuantity(totalWeightKg);
  const selectedFulfillment = fulfillmentOption || "CITY_HUB_PICKUP";
  if (!["CITY_HUB_PICKUP", "DOORSTEP_DELIVERY", "DIRECT_TO_BUYER"].includes(selectedFulfillment)) {
    res.status(400).json({ error: "Choose city-hub pickup, doorstep delivery, or direct buyer delivery." });
    return;
  }
  const normalizedDeliveryZone = typeof deliveryZone === "string" ? deliveryZone.trim() : "";
  if (selectedFulfillment !== "CITY_HUB_PICKUP" && !normalizedDeliveryZone) {
    res.status(400).json({ error: "Provide a delivery zone or destination for the operations team." });
    return;
  }
  if (selectedFulfillment === "DIRECT_TO_BUYER" && totalWeightKg < 1000) {
    res.status(400).json({ error: "Direct-to-buyer truck delivery is available for orders of 1,000 kg or more." });
    return;
  }
  const isPreHarvest = batchRecords.some((batch) =>
    (batch.availabilityMode || (batch.status === "Forecasted" ? "PRE_HARVEST" : "HUB_STOCKED")) === "PRE_HARVEST"
  );
  if (isPreHarvest && preHarvestTermsAccepted !== true) {
    res.status(400).json({ error: "Accept the pre-harvest request conditions before requesting forecasted supply." });
    return;
  }
  const priceRecords = await Promise.all(batchRecords.map(async (batch) => {
    const farmer = await findRecord<Farmer>("farmers", batch.farmerId);
    return marketPrices.find((item) => item.cropType === batch.cropType && item.district === farmer?.district);
  }));
  if (priceRecords.some((price) => !price)) {
    res.status(409).json({ error: "A market price is not available for a selected batch's district and crop." });
    return;
  }
  const activeOrders = await listRecords<Order>("orders");
  for (const allocation of allocations) {
    const batch = batchRecords.find((item) => item.batchId === allocation.batchId)!;
    const reservedKg = reservedQuantityForBatch(batch.batchId, batch.weightKg, activeOrders);
    if (reservedKg + allocation.quantityKg > batch.weightKg) {
      res.status(409).json({ error: `Only ${Math.max(0, batch.weightKg - reservedKg)} kg remains available in batch ${batch.batchId}.` });
      return;
    }
  }
  const totalAmountGHS = allocations.reduce((sum, allocation, index) =>
    sum + allocation.quantityKg * priceRecords[index]!.marketPriceGHS, 0);
  const commissionRate = 0.05;
  const order: Order & { buyerName: string; createdAt: string } = {
    id: newId("order"),
    buyerId: req.user.uid,
    buyerName: typeof buyerName === "string" && buyerName.trim() ? buyerName.trim() : (req.user!.email || "Buyer"),
    batchIds,
    allocations,
    quantityKg: totalWeightKg,
    buyerTier,
    manualReviewRequired: buyerTier === "MANUAL_REVIEW",
    fulfillmentOption: selectedFulfillment as Order["fulfillmentOption"],
    deliveryZone: selectedFulfillment === "CITY_HUB_PICKUP" ? undefined : normalizedDeliveryZone,
    ...(isPreHarvest ? {
      preHarvestTermsAcceptedAt: new Date().toISOString(),
      preHarvestTermsVersion: "pre-harvest-pilot-v1"
    } : {}),
    totalWeightKg,
    pricePerKgGHS: Number((totalAmountGHS / totalWeightKg).toFixed(2)),
    commissionRate,
    totalAmountGHS: Number(totalAmountGHS.toFixed(2)),
    paymentStatus: "Pending",
    fulfillmentStatus: "Requested",
    deliveryStatus: "Preparing",
    createdAt: new Date().toISOString()
  };
  await insertRecord("orders", order);
  res.status(201).json(order);
});

apiRouter.patch("/orders/:orderId/fulfillment", authenticate, async (req, res) => {
  if (!requirePriceAdmin(req, res)) return;
  const { fulfillmentStatus, cancellationReason } = req.body as { fulfillmentStatus?: string; cancellationReason?: string };
  const normalizedCancellationReason = typeof cancellationReason === "string" ? cancellationReason.trim() : "";
  if (!["Accepted", "Rejected", "Cancelled"].includes(fulfillmentStatus || "")) {
    res.status(400).json({ error: "Set fulfillmentStatus to Accepted, Rejected, or Cancelled." });
    return;
  }
  if (fulfillmentStatus === "Cancelled" && !normalizedCancellationReason) {
    res.status(400).json({ error: "Provide a reason when cancelling an accepted order." });
    return;
  }
  const result = await transitionOrder(
    String(req.params.orderId),
    fulfillmentStatus as Order["fulfillmentStatus"],
    normalizedCancellationReason || undefined
  );
  if ("error" in result) {
    if (result.error === "not_found") {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    if (result.error === "invalid_transition") {
      res.status(409).json({ error: "Only requested orders can be accepted or rejected, and only accepted orders can be cancelled." });
      return;
    }
    res.status(409).json({ error: `There is not enough unreserved supply to accept this order${result.batchId ? ` for batch ${result.batchId}` : ""}.` });
    return;
  }
  res.json(result.order);
});

apiRouter.get("/fertilizer-orders", authenticate, async (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }
  const orders = await listRecords<CircularFertilizerOrder>("fertilizerOrders");
  if (req.user.role === "farmer") {
    const ownFarmer = (await listRecords<Farmer>("farmers")).find((farmer) => farmer.authUid === req.user!.uid || farmer.id === req.user!.uid);
    res.json(orders.filter((order) => order.farmerId === ownFarmer?.id));
    return;
  }
  if (!["agent", "admin"].includes(String(req.user.role))) {
    res.status(403).json({ error: "Farmer or field-agent access is required." });
    return;
  }
  const farmerId = typeof req.query.farmerId === "string" ? req.query.farmerId : undefined;
  res.json(farmerId ? orders.filter((order) => order.farmerId === farmerId) : orders);
});

apiRouter.post("/fertilizer-orders", authenticate, async (req, res) => {
  if (!req.user || !["farmer", "agent"].includes(String(req.user.role))) {
    res.status(403).json({ error: "Farmer or field-agent access is required." });
    return;
  }
  const { farmerId, bagsQuantity, seasonalWindow, agentId } = req.body as {
    farmerId?: string; bagsQuantity?: number; seasonalWindow?: string; agentId?: string;
  };
  if (!farmerId || !Number.isInteger(bagsQuantity) || Number(bagsQuantity) <= 0 || !seasonalWindow?.trim()) {
    res.status(400).json({ error: "Provide farmerId, a positive integer bagsQuantity, and seasonalWindow." });
    return;
  }
  const ownFarmer = req.user.role === "farmer"
    ? (await listRecords<Farmer>("farmers")).find((farmer) => farmer.authUid === req.user!.uid || farmer.id === req.user!.uid)
    : undefined;
  if (req.user.role === "farmer" && farmerId !== ownFarmer?.id) {
    res.status(403).json({ error: "You can only request fertilizer for your own farmer profile." });
    return;
  }
  if (!(await findRecord<Farmer>("farmers", farmerId))) {
    res.status(404).json({ error: "Farmer not found." });
    return;
  }
  const order: CircularFertilizerOrder = {
    id: newId("fert"),
    farmerId,
    agentId,
    bagsQuantity: Number(bagsQuantity),
    discountApplied: true,
    seasonalWindow: seasonalWindow.trim(),
    status: "Pending"
  };
  await insertRecord("fertilizerOrders", order);
  res.status(201).json(order);
});

apiRouter.get("/agent-visits", authenticate, async (req, res) => {
  if (!req.user || !["admin", "agent"].includes(String(req.user.role))) {
    res.status(403).json({ error: "Field-agent or administrator access is required." });
    return;
  }
  const visits = await listRecords<{ id: string; status: string; phoneNumber: string }>("agentVisits");
  res.json(req.user.role === "admin" ? visits : visits.filter((visit) => visit.status === "Requested"));
});

apiRouter.post("/agent-visits", authenticate, async (req, res) => {
  if (!req.user || req.user.role !== "farmer") {
    res.status(403).json({ error: "A farmer account is required to request an agent visit." });
    return;
  }
  const { phoneNumber, note } = req.body as { phoneNumber?: string; note?: string };
  if (!phoneNumber || !/^(\+233|0)\d{9,12}$/.test(phoneNumber)) {
    res.status(400).json({ error: "Provide a valid Ghanaian phone number." });
    return;
  }
  const farmers = await listRecords<Farmer>("farmers");
  const farmer = farmers.find((item) => item.authUid === req.user!.uid || item.id === req.user!.uid);
  if (!farmer || farmer.phoneNumber !== phoneNumber) {
    res.status(403).json({ error: "Visit requests must match your signed-in farmer account." });
    return;
  }
  const visit = {
    id: newId("visit"),
    phoneNumber,
    farmerId: farmer?.id,
    note: typeof note === "string" ? note.trim() : "",
    status: "Requested",
    createdAt: new Date().toISOString()
  };
  await insertRecord("agentVisits", visit);
  res.status(201).json(visit);
});

apiRouter.patch("/agent-visits/:visitId/status", authenticate, async (req, res) => {
  if (!requirePriceAdmin(req, res)) return;
  const status = req.body.status as string;
  if (!["Accepted", "Completed", "Cancelled"].includes(status)) {
    res.status(400).json({ error: "Set status to Accepted, Completed, or Cancelled." });
    return;
  }
  const updated = await updateRecordBy<{ id: string; status: string }>(
    "agentVisits", (visit) => visit.id === req.params.visitId, { status }
  );
  if (!updated) {
    res.status(404).json({ error: "Agent visit request not found." });
    return;
  }
  res.json(updated);
});

apiRouter.get("/advisories", (req, res, next) => {
  if (req.query.all === "true") return authenticate(req, res, next);
  return next();
}, async (req, res) => {
  let advisories = await listRecords<WeatherAdvisory>("advisories");
  const region = typeof req.query.region === "string" ? req.query.region.toLowerCase() : undefined;
  const district = typeof req.query.district === "string" ? req.query.district.toLowerCase() : undefined;
  if (req.query.all === "true" && !requirePriceAdmin(req, res)) return;
  if (req.query.all !== "true") {
    const now = new Date();
    advisories = advisories.filter((advisory) => advisory.published && new Date(advisory.validUntil) >= now);
  }
  if (region) {
    advisories = advisories.filter((advisory) => advisory.region.toLowerCase() === region);
  }
  if (district) {
    advisories = advisories.filter((advisory) => !advisory.district || advisory.district.toLowerCase() === district);
  }
  res.json(advisories.sort((left, right) => right.validFrom.localeCompare(left.validFrom)));
});

apiRouter.put("/advisories", authenticate, async (req, res) => {
  if (!requirePriceAdmin(req, res)) return;
  const { id, region, district, language, title, message, severity, validFrom, validUntil, published } = req.body as Partial<WeatherAdvisory>;
  if (
    typeof region !== "string" || !region.trim() || !["twi", "ewe", "ga", "hausa", "en"].includes(language || "") ||
    typeof title !== "string" || title.trim().length < 3 || typeof message !== "string" || message.trim().length < 5 ||
    !["Info", "Watch", "Warning"].includes(severity || "") ||
    typeof validFrom !== "string" || Number.isNaN(Date.parse(validFrom)) ||
    typeof validUntil !== "string" || Number.isNaN(Date.parse(validUntil)) || Date.parse(validUntil) < Date.parse(validFrom)
  ) {
    res.status(400).json({ error: "Provide region, language, title, message, severity, and a valid advisory window." });
    return;
  }
  const advisory: WeatherAdvisory = {
    id: id || newId("advisory"),
    region: region.trim(),
    district: district?.trim() || undefined,
    language: language as WeatherAdvisory["language"],
    title: title.trim(),
    message: message.trim(),
    severity: severity as WeatherAdvisory["severity"],
    validFrom,
    validUntil,
    published: Boolean(published),
    createdAt: new Date().toISOString(),
    createdBy: req.user!.uid
  };
  await upsertRecord("advisories", (item) => item.id === advisory.id, advisory);
  res.json(advisory);
});

apiRouter.patch("/batches/:batchId/status", authenticate, async (req, res) => {
  if (!req.user || !["admin", "agent"].includes(String(req.user.role))) {
    res.status(403).json({ error: "Field-agent or administrator access is required." });
    return;
  }
  if (req.user.role === "agent") {
    const existing = (await listRecords<HarvestBatch>("batches")).find((item) => item.batchId === req.params.batchId);
    if (existing?.verifiedByAgentId !== req.user.uid) {
      res.status(403).json({ error: "Agents can only update batches they verified." });
      return;
    }
  }
  const allowed = ["Forecasted", "Harvested", "In-Transit", "Delivered", "Processed"];
  const { status } = req.body as { status?: string };
  if (!status || !allowed.includes(status)) {
    res.status(400).json({ error: "Invalid batch status." });
    return;
  }
  const batches = await listRecords<HarvestBatch>("batches");
  const batch = batches.find((item) => item.batchId === req.params.batchId);
  if (!batch) {
    res.status(404).json({ error: "Batch not found." });
    return;
  }
  const updated = await updateRecordBy<HarvestBatch>(
    "batches",
    (item) => item.batchId === batch.batchId,
    {
      status: status as HarvestBatch["status"],
      ...(status === "Forecasted" ? { availabilityMode: "PRE_HARVEST" as const } : {}),
      ...(status === "Harvested" ? { availabilityMode: "HUB_STOCKED" as const } : {})
    }
  );
  res.json(updated);
});
