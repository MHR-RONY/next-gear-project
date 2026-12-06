// Demonstrates: Taka formatting and discount helpers built on Intl.NumberFormat.
// Copied from the production source with only this header added.

/** Bangladeshi Taka currency symbol */
const TAKA = "৳";

/**
 * Formats a number as Bangladeshi Taka currency.
 * Omits decimal places for whole numbers.
 *
 * @example
 * formatMoney(1500)    // => "৳ 1,500"
 * formatMoney(1500.5)  // => "৳ 1,500.50"
 */
export function formatMoney(amount: number): string {
  const formatted = new Intl.NumberFormat("en-BD", {
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(amount);
  return `${TAKA} ${formatted}`;
}

/**
 * Formats a number with thousand separators, no currency symbol.
 *
 * @example formatNumber(1500.5) // => "1,500.50"
 */
export function formatNumber(amount: number): string {
  return new Intl.NumberFormat("en-BD", {
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(amount);
}

/**
 * Calculates the percentage discount between price and compareAt.
 * Returns null if there's no valid discount.
 *
 * @example formatPercentOff(800, 1000) // => 20
 */
export function formatPercentOff(price: number, compareAt?: number): number | null {
  if (!compareAt || compareAt <= price) return null;
  return Math.round(((compareAt - price) / compareAt) * 100);
}

/**
 * Calculates the absolute saving amount.
 * Returns 0 if there's no valid discount.
 *
 * @example savingsAmount(800, 1000) // => 200
 */
export function savingsAmount(price: number, compareAt?: number): number {
  if (!compareAt || compareAt <= price) return 0;
  return compareAt - price;
}

/**
 * Formats a compact large number (e.g., 1500 => "1.5K").
 *
 * @example compactNumber(1500000) // => "1.5M"
 */
export function compactNumber(n: number): string {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

/**
 * Returns true if the given price is discounted compared to compareAt.
 */
export function isDiscounted(price: number, compareAt?: number): boolean {
  return !!compareAt && compareAt > price;
}
