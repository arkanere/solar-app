/**
 * "Get free solar quotes in {district}" — geo-listing.md §5 sections 7 and 11,
 * IN only. It points at /{cc}/get-quotes, the one page with the India form.
 *
 * District, city and size pages show it twice: above the installer list, and
 * again lower for a reader who scrolled past the first.
 *
 * `action` filled, matching CallButton: this and the call buttons are the two
 * primary actions on the page, and rule 2 says that is the one thing the hue
 * means.
 */

export function QuoteCTA({ country, place }: { country: string; place: string }) {
  return (
    <p className="text-center">
      <a
        href={`/${country}/get-quotes/`}
        className="inline-flex items-center justify-center rounded-md bg-action px-lg py-sm text-base font-semibold text-action-ink no-underline transition-colors duration-fast ease-standard hover:bg-action-hover"
      >
        Get free solar quotes in {place}
      </a>
    </p>
  );
}
