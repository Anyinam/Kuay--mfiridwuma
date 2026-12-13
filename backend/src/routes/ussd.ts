import { Router } from "express";
import type { Farmer, HarvestBatch, MarketPrice, Order } from "@circular/shared";
import { SUPPORTED_CROPS } from "@circular/shared";
import { listRecords, insertRecord, newId } from "../services/store";

export const ussdRouter = Router();

ussdRouter.post("/", async (req, res) => {
  const { sessionId, phoneNumber, text } = req.body as {
    sessionId?: string;
    phoneNumber?: string;
    text?: string;
  };
  if (!sessionId || !phoneNumber) {
    res.status(400).send("END Invalid USSD payload");
    return;
  }

  const choices = (text || "").split("*").filter(Boolean);
  const choice = choices.at(-1);
  let response: string;
  const farmers = await listRecords<Farmer>("farmers");
  const farmer = farmers.find((item) => item.phoneNumber === phoneNumber);

  if (!choices.length || choice === "0") {
    response = "CON Circular Agri-Market\n1. Daily prices\n2. Seasonal advisory\n3. Request field agent\n4. MoMo payout status";
  } else if (choices[0] === "1") {
    if (choices.length === 1) {
      response = `CON Select crop\n${SUPPORTED_CROPS.map((crop, index) => `${index + 1}. ${crop}`).join("\n")}`;
    } else {
      const cropType = SUPPORTED_CROPS[Number(choices[1]) - 1];
      if (!cropType) response = "END Invalid crop selection.";
      else {
        const prices = await listRecords<MarketPrice & { id: string }>("prices");
        const localPrices = prices.filter((price) => price.cropType === cropType && (!farmer || price.district === farmer.district));
        response = localPrices.length
          ? `END ${cropType} prices${farmer ? ` in ${farmer.district}` : ""}: ${localPrices.map((price) => `${price.district} farm gate GHS ${price.farmGatePriceGHS.toFixed(2)}/kg, market GHS ${price.marketPriceGHS.toFixed(2)}/kg`).join("; ")}`
          : `END No verified ${cropType} price is published for your area yet.`;
      }
    }
  } else if (choices[0] === "2") {
    if (choices.length === 1) {
      response = "CON Choose language\n1. Twi\n2. Ewe\n3. Ga\n4. Hausa";
    } else {
      response = "END Voice/SMS advisory delivery is not configured yet. Please contact your field agent.";
    }
  } else if (choices[0] === "3") {
    await insertRecord("agentVisits", {
      id: newId("visit"),
      phoneNumber,
      farmerId: farmer?.id,
      note: "Visit requested via USSD",
      status: "Requested",
      createdAt: new Date().toISOString()
    });
    response = "END Your field-agent visit request has been recorded.";
  } else if (choices[0] === "4") {
    if (!farmer) {
      response = "END No farmer profile is linked to this phone number. Please contact a field agent.";
    } else {
      const batches = await listRecords<HarvestBatch>("batches");
      const farmerBatchIds = new Set(batches.filter((batch) => batch.farmerId === farmer.id).map((batch) => batch.batchId));
      const orders = await listRecords<Order & { fulfillmentStatus?: string }>("orders");
      const farmerOrders = orders.filter((order) => order.batchIds.some((batchId) => farmerBatchIds.has(batchId)));
      response = farmerOrders.length
        ? `END ${farmerOrders.length} order(s). Latest payment status: ${farmerOrders.at(-1)?.paymentStatus}.`
        : "END No buyer payment or payout record is available yet.";
    }
  } else {
    response = "END Invalid selection. Please dial again.";
  }
  res.type("text/plain").send(response);
});
