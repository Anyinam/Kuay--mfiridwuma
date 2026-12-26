import { z } from "zod";
import { SUPPORTED_CROPS } from "./constants";

export const gpsPointSchema = z.object({ lat: z.number(), lng: z.number() });

export const farmerSchema = z.object({
  id: z.string().min(1),
  fullName: z.string().min(2),
  phoneNumber: z.string().regex(/^(\+[1-9]\d{7,14}|0\d{9,12})$/),
  preferredLanguage: z.enum(["twi", "ewe", "ga", "hausa", "en"]),
  region: z.string(),
  district: z.string(),
  community: z.string(),
  momoNetwork: z.enum(["MTN", "Telecel", "AT"]),
  momoNumber: z.string(),
  onboardingChannel: z.enum(["self-app", "field-agent", "ussd"]),
  registeredByAgentId: z.string().nullable().optional(),
  createdAt: z.string()
});

export const farmPlotSchema = z.object({
  id: z.string(),
  farmerId: z.string(),
  cropType: z.enum(SUPPORTED_CROPS),
  acreage: z.number().positive(),
  gpsCoordinates: z.array(gpsPointSchema).min(3),
  plantingDate: z.string(),
  expectedHarvestDate: z.string(),
  estimatedYieldKg: z.number().nonnegative(),
  fertilizerApplied: z.boolean()
});

export const harvestBatchSchema = z.object({
  batchId: z.string(),
  farmerId: z.string(),
  farmPlotId: z.string(),
  verifiedByAgentId: z.string().optional(),
  listingReviewStatus: z.enum(["Pending", "Approved", "Rejected"]).optional(),
  listingReviewNote: z.string().optional(),
  listingReviewedAt: z.string().optional(),
  cropType: z.enum(SUPPORTED_CROPS),
  availabilityMode: z.enum(["PRE_HARVEST", "HUB_STOCKED"]).optional(),
  weightKg: z.number().positive(),
  moistureContentPercent: z.number().min(0).max(100),
  qualityGrade: z.enum(["Export-Grade", "Processing-Grade", "Local-Market"]),
  status: z.enum(["Forecasted", "Harvested", "In-Transit", "Delivered", "Processed"]),
  timestamp: z.string()
});
