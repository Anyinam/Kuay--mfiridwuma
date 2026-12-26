import { NATIONAL_MARKET_DISTRICT } from "./constants";
import type { CropType, MarketPrice } from "./types";

export function isNationalMarketPrice(price: Pick<MarketPrice, "district" | "scope">): boolean {
  return price.scope === "national" ||
    price.district.trim().toLowerCase() === NATIONAL_MARKET_DISTRICT.toLowerCase();
}

export function marketPriceForDistrict<T extends MarketPrice>(
  prices: readonly T[],
  cropType: CropType,
  district: string
): T | undefined {
  const districtPrice = prices.find((price) =>
    price.cropType === cropType &&
    !isNationalMarketPrice(price) &&
    price.district.trim().toLowerCase() === district.trim().toLowerCase()
  );
  return districtPrice ?? prices.find((price) =>
    price.cropType === cropType && isNationalMarketPrice(price)
  );
}

export function marketPricesForDistrict<T extends MarketPrice>(
  prices: readonly T[],
  district: string
): T[] {
  const cropTypes = new Set(prices.map((price) => price.cropType));
  const selected: T[] = [];
  for (const cropType of cropTypes) {
    const price = marketPriceForDistrict(prices, cropType, district);
    if (price) selected.push(price);
  }
  return selected;
}
