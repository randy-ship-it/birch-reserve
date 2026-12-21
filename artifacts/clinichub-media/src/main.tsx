import { createRoot } from 'react-dom/client';

import App from './App';
import { ErrorBoundary } from '@/components/error-boundary';

import './index.css';
import { captureAttribution } from '@/lib/attribution';
import { captureIntakeQr } from '@/lib/intakeQr';
import { initAnalytics } from '@/lib/analytics';
import { initPostHog } from '@/lib/posthog';
import { initSiteAnalytics } from '@/lib/siteAnalytics';
import { ensurePromo } from '@/lib/promo';
import { trackAiReferral } from '@/lib/aiRef';
import { ensureIoExplain } from '@/lib/ioExplain';

// First-touch UTM / referrer / landing page, then analytics (both no-op safely).
captureAttribution();
captureIntakeQr();
initAnalytics();
initPostHog();
// First-party page views, scroll, named clicks, forms (no cookies, no PII, off under Do Not Track).
initSiteAnalytics();
// Street team link + promo code: keep ?st= / ?code= for 30 days (last touch), count the visit.
ensurePromo();
// AI-search referral (ChatGPT, Perplexity, Grok, Gemini, Copilot...): one aggregate event per visit.
trackAiReferral();
// First plain "IO" on each page reads "insertion order (IO)" with a short expandable explainer.
ensureIoExplain();

createRoot(document.getElementById('root')!, {
  // Keeps caught errors off reportError(), which would raise the dev overlay.
  onCaughtError: (error, errorInfo) => {
    console.error(error, errorInfo.componentStack);
  },
}).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
