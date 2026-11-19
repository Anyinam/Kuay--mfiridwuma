import { Router } from "express";
const { sendAdvisory } = require("../services/advisoryService");
const circular = require("../services/circularService");
const momo = require("../services/momoService");

export const serviceRouter = Router();

serviceRouter.post("/advisory", async (req, res) => {
  res.json(await sendAdvisory(req.body));
});

serviceRouter.post("/payout", async (req, res) => {
  try { res.json(await momo.escrowAndPayout(req.body)); }
  catch (error) {
    const message = (error as Error).message;
    res.status(message.includes("not implemented") ? 501 : 400).json({ error: message });
  }
});

serviceRouter.post("/allocate-processing", (req, res) => {
  res.json(circular.allocateCircularProcessing(req.body.batches || []));
});
