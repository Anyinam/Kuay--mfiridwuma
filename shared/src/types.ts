export type Language = "twi" | "ewe" | "ga" | "hausa" | "en";
export type MomoNetwork = "MTN" | "Telecel" | "AT";
export type CropType = "Maize" | "Cassava";

export interface GpsPoint {
  lat: number;
  lng: number;
}

export interface Farmer {
  id: string;
  fullName: string;
  phoneNumber: string;
  preferredLanguage: Language;
  region: string;
  district: string;
  community: string;
  momoNetwork: MomoNetwork;
  momoNumber: string;
  onboardingChannel: "self-app" | "field-agent" | "ussd";
  registeredByAgentId?: string;
  authUid?: string;
  createdAt: string;
}

export interface FarmPlot {
  id: string;
  farmerId: string;
  cropType: CropType;
  acreage: number;
  gpsCoordinates: GpsPoint[];
  plantingDate: string;
  expectedHarvestDate: string;
  estimatedYieldKg: number;
  fertilizerApplied: boolean;
}

export interface HarvestBatch {
  batchId: string;
  farmerId: string;
  farmPlotId: string;
  verifiedByAgentId?: string;
  cropType: CropType;
  weightKg: number;
  moistureContentPercent: number;
  qualityGrade: "Export-Grade" | "Processing-Grade" | "Local-Market";
  status: "Forecasted" | "Harvested" | "In-Transit" | "Delivered" | "Processed";
  timestamp: string;
}

export interface Order {
  id: string;
  buyerId: string;
  batchIds: string[];
  totalWeightKg: number;
  pricePerKgGHS: number;
  commissionRate: number;
  totalAmountGHS: number;
  paymentStatus: "Pending" | "Escrow" | "Settled";
  fulfillmentStatus: "Requested" | "Accepted" | "Rejected";
  deliveryStatus: "Preparing" | "In-Transit" | "Delivered";
}

export interface CircularFertilizerOrder {
  id: string;
  farmerId: string;
  agentId?: string;
  bagsQuantity: number;
  discountApplied: boolean;
  seasonalWindow: string;
  status: "Pending" | "Approved" | "Dispatched" | "Delivered";
}

export interface MarketPrice {
  cropType: CropType;
  district: string;
  farmGatePriceGHS: number;
  marketPriceGHS: number;
  updatedAt: string;
}

export interface WeatherAdvisory {
  id: string;
  region: string;
  district?: string;
  language: Language;
  title: string;
  message: string;
  severity: "Info" | "Watch" | "Warning";
  validFrom: string;
  validUntil: string;
  published: boolean;
  createdAt: string;
  createdBy: string;
}

export interface BuyerProfile {
  id: string;
  displayName: string;
  email: string;
  createdAt: string;
}
