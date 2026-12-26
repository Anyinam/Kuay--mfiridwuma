export type Language = "twi" | "ewe" | "ga" | "hausa" | "en";
export type MomoNetwork = "MTN" | "Telecel" | "AT";
export type CropType = "Maize" | "Cassava" | "Soybeans" | "Tomatoes" | "Peppers";
export type AvailabilityMode = "PRE_HARVEST" | "HUB_STOCKED";
export type FulfillmentOption = "CITY_HUB_PICKUP" | "DOORSTEP_DELIVERY" | "DIRECT_TO_BUYER";
export type BuyerTier = "SMALL_ORDER" | "MANUAL_REVIEW" | "COMMERCIAL";
export type MarketPriceScope = "district" | "national";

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
  registeredByAgentId?: string | null;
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
  listingReviewStatus?: "Pending" | "Approved" | "Rejected";
  listingReviewNote?: string;
  listingReviewedAt?: string;
  cropType: CropType;
  weightKg: number;
  moistureContentPercent: number;
  qualityGrade: "Export-Grade" | "Processing-Grade" | "Local-Market";
  status: "Forecasted" | "Harvested" | "In-Transit" | "Delivered" | "Processed";
  availabilityMode?: AvailabilityMode;
  availableKg?: number;
  reservedKg?: number;
  timestamp: string;
}

export interface OrderAllocation {
  batchId: string;
  quantityKg: number;
}

export interface Order {
  id: string;
  buyerId: string;
  batchIds: string[];
  totalWeightKg: number;
  pricePerKgGHS: number;
  commissionRate: number;
  totalAmountGHS: number;
  allocations?: OrderAllocation[];
  quantityKg?: number;
  buyerTier?: BuyerTier;
  manualReviewRequired?: boolean;
  fulfillmentOption?: FulfillmentOption;
  deliveryZone?: string;
  preHarvestTermsAcceptedAt?: string;
  preHarvestTermsVersion?: string;
  cancellationReason?: string;
  paymentStatus: "Pending" | "Escrow" | "Settled";
  fulfillmentStatus: "Requested" | "Accepted" | "Rejected" | "Cancelled";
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
  approvedAt?: string;
  dispatchedAt?: string;
  deliveredAt?: string;
}

export interface MarketPrice {
  cropType: CropType;
  district: string;
  scope?: MarketPriceScope;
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
