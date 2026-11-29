import { useLocation } from "wouter";
import { CURRENCIES, useCurrency } from "@/lib/currency";

/** Visible USD/CAD switch. Always shown so nobody is stuck in the wrong currency. */
export function CurrencyToggle({ className = "" }: { className?: string }) {
  const { currency, setCurrency } = useCurrency();
  const [location] = useLocation();
  // BR-89 (Randy, Nov 29 2026): the homepage order desk is priced in CAD for everyone.
  if (location === "/") {
    return (
      <span data-testid="currency-note" className={`inline-flex items-center rounded-md border border-border px-2 py-1.5 text-xs font-semibold ${className}`}>
        Prices in CAD
      </span>
    );
  }
  // USD only for now (no CAD checkout until it is tested): show a plain label instead of a switch.
  if (CURRENCIES.length < 2) {
    return (
      <span data-testid="currency-note" className={`inline-flex items-center rounded-md border border-border px-2 py-1.5 text-xs font-semibold ${className}`}>
        Prices in USD
      </span>
    );
  }
  return (
    <div
      role="group"
      aria-label="Currency"
      data-testid="currency-toggle"
      className={`inline-flex items-center overflow-hidden rounded-md border border-border text-xs font-semibold ${className}`}
    >
      {CURRENCIES.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={currency === c}
          data-testid={`currency-${c}`}
          onClick={() => setCurrency(c)}
          className={`inline-flex min-h-10 min-w-11 items-center justify-center px-2.5 transition-colors ${
            currency === c ? "bg-accent text-accent-foreground" : "bg-background text-foreground hover:bg-secondary"
          }`}
        >
          {c.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
