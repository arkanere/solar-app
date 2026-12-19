/**
 * GA and PostHog. Client-only. They load for everyone, without a banner,
 * except a visitor who pressed Decline on the old consent banner. The privacy
 * policy (section 8) describes this; keep the two in step.
 *
 * posthog-js is ~195KB, so it is a dynamic import: no first paint pays for it.
 */
import type { PostHog } from 'posthog-js';

const GA_ID = 'G-BXXPPJ3LK8';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/** Where the old consent banner stored the visitor's choice. */
const CONSENT_KEY = 'analytics_consent';

/**
 * Hides the private values our own pages carry in their address: the lead key
 * on /thank-you, the token on /confirm-request, the email on /unsubscribe.
 * PostHog and Umami addresses go through this before they are sent. GA builds
 * its own, so it stays off those pages instead.
 */
export function hideKeys(text: string): string {
  return text.replace(/([?&](?:ref|token|unsubscribe)=)[^&#\s"]+/g, '$1hidden');
}

let posthog: PostHog | null = null;
let loaded = false;

export function loadAnalytics() {
  if (loaded || window.localStorage.getItem(CONSENT_KEY) === 'declined') return;
  loaded = true;
  loadGoogleAnalytics();
  void loadPosthog();
}

/** A PostHog custom event. A no-op until PostHog has loaded. */
export function capture(event: string, properties?: Record<string, unknown>) {
  posthog?.capture(event, properties);
}

/** A client navigation. A no-op until the trackers have loaded. GA counts its own page views. */
export function capturePageview() {
  if (loaded) loadGoogleAnalytics();
  posthog?.capture('$pageview', { $current_url: window.location.href });
}

const hasKey = () => hideKeys(window.location.href) !== window.location.href;

function loadGoogleAnalytics() {
  if (window.gtag || hasKey()) return;

  // Back to a page with a key: start that page again, without GA.
  window.addEventListener('popstate', () => {
    if (!hasKey()) return;
    Object.assign(window, { [`ga-disable-${GA_ID}`]: true });
    window.location.reload();
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(script);

  window.dataLayer = window.dataLayer || [];
  // gtag.js reads `arguments` objects off dataLayer, not arrays — this must
  // stay a function expression that pushes `arguments`.
  window.gtag = function () {
    window.dataLayer!.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', GA_ID, { page_referrer: hideKeys(document.referrer) });
}

async function loadPosthog() {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key) return;
  const ph = (await import('posthog-js')).default;
  ph.init(key, {
    api_host: 'https://us.i.posthog.com',
    capture_pageview: false, // manual — `Analytics` sends one per navigation
    capture_pageleave: true,
    session_recording: {
      maskAllInputs: true, // the lead form takes phone, email and location
      maskCapturedNetworkRequestFn: (request) => ({ ...request, name: hideKeys(request.name) })
    },
    before_send: (event) => {
      if (!event) return event;
      for (const bag of [event.properties, event.$set, event.$set_once]) {
        for (const key in bag) {
          if (typeof bag[key] === 'string') bag[key] = hideKeys(bag[key]);
        }
      }
      return event;
    },
    autocapture: true,
    person_profiles: 'identified_only'
  });
  posthog = ph;
  capturePageview();
}
