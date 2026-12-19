/**
 * The arithmetic behind the three calculators.
 *
 * In the SvelteKit app these formulae are written twice: the PM Surya Ghar
 * slabs and the system cost appear identically in
 * `tools/solar-calculator/+page.svelte` and `tools/subsidy-checker/+page.svelte`,
 * as `$derived` expressions inside the markup. Two copies of the same
 * published money figure is a drift waiting to happen — if the scheme changes
 * and only one page is edited, the site quotes two different subsidies for the
 * same system. They are one function each here.
 *
 * Pure, and deliberately not 'use client': these are imported by the client
 * calculators and bundled with them, but nothing in here touches the browser,
 * so the same numbers can be reached from a server component or a test.
 *
 * System cost comes from the price table in lib/directory/pricing.ts, so the
 * calculators and the directory pages quote the same price.
 *
 * **Every constant below is a market assumption, not a measurement.** Named
 * rather than inlined so that when someone does source them, there is one
 * place to change.
 */

import { PRICING, type PriceRange } from '@/lib/directory/pricing';

/** Average peak sun hours per day across India. */
export const PEAK_SUN_HOURS = 4.5;

/** PM Surya Ghar central subsidy: Rs/kW for the first 2 kW, then 2-3 kW. */
const SUBSIDY_FIRST_2KW = 30_000;
const SUBSIDY_NEXT_1KW = 18_000;

/** The scheme's ceiling — 3 kW and above all get this. */
export const SUBSIDY_MAX = 78_000;

/**
 * System size for a monthly bill: units per day over peak sun hours.
 *
 * The floor is 1 kW. Below that the market does not sell a rooftop system, so
 * 0.4 kW would be a number no installer can quote against.
 */
export function systemSizeFromBill(monthlyBill: number, ratePerUnit: number): number {
  const monthlyUnits = Math.round(monthlyBill / ratePerUnit);
  return Number(Math.max(1, monthlyUnits / 30 / PEAK_SUN_HOURS).toFixed(1));
}

/**
 * Installed cost before any subsidy, from the published price table.
 *
 * A size between two rows is a straight line between them. A size outside the
 * table uses the nearest row's price per kW. Rounded to Rs 1,000.
 */
export function costRange(systemSizeKw: number): PriceRange {
  const first = PRICING[0]!;
  const last = PRICING[PRICING.length - 1]!;

  const at = (end: 'low' | 'high') => {
    let cost: number;
    if (systemSizeKw <= first.kw) {
      cost = (first.grossRange[end] / first.kw) * systemSizeKw;
    } else if (systemSizeKw >= last.kw) {
      cost = (last.grossRange[end] / last.kw) * systemSizeKw;
    } else {
      const i = PRICING.findIndex((row) => row.kw >= systemSizeKw);
      const a = PRICING[i - 1]!;
      const b = PRICING[i]!;
      const share = (systemSizeKw - a.kw) / (b.kw - a.kw);
      cost = a.grossRange[end] + share * (b.grossRange[end] - a.grossRange[end]);
    }
    return Math.round(cost / 1000) * 1000;
  };

  return { low: at('low'), high: at('high') };
}

/** Units a system makes in a year. Full sun hours with no losses, so a little high. */
export function annualGeneration(systemSizeKw: number): number {
  return Math.round(systemSizeKw * PEAK_SUN_HOURS * 365);
}

/** Rupees saved a month. Never more than the bill itself. */
export function monthlySaving(
  systemSizeKw: number,
  monthlyBill: number,
  ratePerUnit: number
): number {
  return Math.min(monthlyBill, Math.round((annualGeneration(systemSizeKw) * ratePerUnit) / 12));
}

/**
 * The central subsidy for a system size, in rupees.
 *
 * `eligible` is what the two callers disagree about and the only reason this
 * takes a flag: the solar calculator gates on the system being on-grid, the
 * subsidy checker gates on on-grid AND a residential connection. Both mean
 * "this system qualifies", so the slab table does not need to know which
 * question was asked.
 */
export function centralSubsidy(systemSizeKw: number, eligible: boolean): number {
  if (!eligible) return 0;
  if (systemSizeKw <= 2) return Math.round(systemSizeKw * SUBSIDY_FIRST_2KW);
  if (systemSizeKw <= 3) return 60_000 + Math.round((systemSizeKw - 2) * SUBSIDY_NEXT_1KW);
  return SUBSIDY_MAX;
}

/**
 * EMI on a reducing-balance loan: P·r·(1+r)^n / ((1+r)^n − 1).
 *
 * The zero-rate branch is not defensive padding — the formula divides by
 * (1+r)^n − 1, which is exactly 0 when the rate is 0, and the slider's range
 * does not reach 0 but a bank row's parsed rate could.
 */
export function emi(principal: number, annualRatePercent: number, months: number): number {
  if (annualRatePercent === 0) return principal / months;
  const r = annualRatePercent / 12 / 100;
  return (principal * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
}

/**
 * Rupees, grouped Indian-style. `en-IN` puts the separators at the lakh and
 * crore, which is the grouping every other figure on this site uses.
 */
export function rupees(n: number): string {
  return `Rs ${Math.round(n).toLocaleString('en-IN')}`;
}

/** A price range, each end printed by `format`. On a narrow screen it wraps only at the dash. */
export function rupeesRange({ low, high }: PriceRange, format = rupees): string {
  const print = (n: number) => format(n).replace(/ /g, '\u00a0');
  return `${print(low)} – ${print(high)}`;
}

/**
 * Rupees, abbreviated past a lakh — "Rs 3.2 Lakh". For the result tiles only,
 * where the figure is a headline and six digits do not fit the column on a
 * phone. Every breakdown row prints the full number.
 */
export function rupeesShort(n: number): string {
  if (Math.abs(n) >= 100_000) return `Rs ${(n / 100_000).toFixed(1)} Lakh`;
  return rupees(n);
}
