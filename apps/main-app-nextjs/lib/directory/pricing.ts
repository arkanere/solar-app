/**
 * Indicative PM Surya Ghar pricing, by system size. IN only.
 *
 * Hardcoded constants, as in the SvelteKit original — nothing here reads the
 * database. Lifted out of `SubsidySection.tsx` when the size leaf arrived,
 * because the leaf's pricing tiles (geo-listing.md §5 section 5) show one row
 * of the same table that section renders in full. The SvelteKit app kept two
 * copies of these numbers, one per component, and they are the sort of
 * constant that drifts quietly: same figures, two files, no test.
 *
 * `kw` is the key the leaf slug resolves to, so `3kw-solar-system` finds its
 * row by number rather than by parsing the `size` label back out.
 */
export type PricingRow = {
  kw: number;
  /** Display label for the table's row header. */
  size: string;
  /** Same range as `gross`, in rupees, for lib/tools/estimate.ts. */
  grossRange: PriceRange;
  gross: string;
  subsidy: string;
  net: string;
  savings: string;
};

/** Rupees. */
export type PriceRange = { low: number; high: number };

export const PRICING: PricingRow[] = [
  {
    kw: 1,
    size: '1 kW',
    grossRange: { low: 65_000, high: 80_000 },
    gross: '₹65,000 – ₹80,000',
    subsidy: '₹30,000',
    net: '₹35,000 – ₹50,000',
    savings: '~₹7,000'
  },
  {
    kw: 2,
    size: '2 kW',
    grossRange: { low: 130_000, high: 160_000 },
    gross: '₹1,30,000 – ₹1,60,000',
    subsidy: '₹60,000',
    net: '₹70,000 – ₹1,00,000',
    savings: '~₹14,000'
  },
  {
    kw: 3,
    size: '3 kW',
    grossRange: { low: 180_000, high: 220_000 },
    gross: '₹1,80,000 – ₹2,20,000',
    subsidy: '₹78,000',
    net: '₹1,02,000 – ₹1,42,000',
    savings: '~₹21,000'
  },
  {
    kw: 5,
    size: '5 kW',
    grossRange: { low: 280_000, high: 350_000 },
    gross: '₹2,80,000 – ₹3,50,000',
    subsidy: '₹78,000',
    net: '₹2,02,000 – ₹2,72,000',
    savings: '~₹35,000'
  },
  {
    kw: 10,
    size: '10 kW',
    grossRange: { low: 550_000, high: 700_000 },
    gross: '₹5,50,000 – ₹7,00,000',
    subsidy: '₹78,000',
    net: '₹4,72,000 – ₹6,22,000',
    savings: '~₹70,000'
  }
];

/**
 * The sizes the chip rows link to and the leaf slugs that have a priced row.
 * A slug like `4kw-solar-system` still resolves and renders — it just has no
 * tile row, which the section handles.
 */
export const COMMON_SIZES = PRICING.map((r) => r.kw);

export function pricingFor(kw: number): PricingRow | null {
  return PRICING.find((r) => r.kw === kw) ?? null;
}

/**
 * Solar pump price by HP: complete system with submersible pump, before
 * subsidy. From web research on 2026-12-19, not an official price list, so show
 * it as "approximate". 1 and 2 HP come from one installer only.
 */
export const PUMP_PRICING: Record<string, PriceRange> = {
  '1': { low: 90_000, high: 125_000 },
  '2': { low: 130_000, high: 180_000 },
  '3': { low: 200_000, high: 280_000 },
  '5': { low: 300_000, high: 400_000 },
  '7.5': { low: 400_000, high: 550_000 },
  '10': { low: 550_000, high: 750_000 },
  // The 3 to 5 HP range.
  not_sure: { low: 200_000, high: 400_000 }
};
