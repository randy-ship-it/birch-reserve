/**
 * /intake only (SHD-6): example brand layers for the five retail spots shown under "Retail micro clinic layers".
 * Every brand here is INVENTED for illustration. Never a real third-party brand, logo or product. No location counts,
 * no profit, rate or revenue-split language, and the retail spots are never called clinics.
 */
export type RetailLayerExample = {
  key: string;
  /** Card name: the type of retail spot, then the brand layer. */
  name: string;
  scene: "shelf" | "counter" | "wall";
  hue: number;
  brand: string;
  /** One short line on what the invented brand offers. */
  line: string;
  offer: string;
  cta: string;
  /** Brand colour for the mockup's mark and button (all pass 4.5:1 with white text). */
  color: string;
};

export const RETAIL_LAYER_EXAMPLES: readonly RetailLayerExample[] = [
  { key: "pharmacy-joint-care", name: "Pharmacy counter · Joint care", scene: "shelf", hue: 0, brand: "Hollowbrook", line: "Daily joint support, made simple.", offer: "First tub, 15% off", cta: "Claim offer", color: "#1f6b57" },
  { key: "grocery-healthy-snacks", name: "Grocery wellness aisle · Healthy snacks", scene: "counter", hue: 40, brand: "Crumbfield", line: "Snacks that keep you going all day.", offer: "Free sample pack with your first box", cta: "Get my sample", color: "#b4471f" },
  { key: "gym-recovery-gear", name: "Gym front desk · Recovery gear", scene: "wall", hue: 80, brand: "Loopstride", line: "Rollers and bands for tired legs.", offer: "Roller and stretch guide bundle", cta: "See the bundle", color: "#3a49a6" },
  { key: "health-food-sleep", name: "Health food shop · Sleep and calm", scene: "shelf", hue: 150, brand: "Duskwell", line: "Gentle teas for better nights.", offer: "Try the sleep sampler", cta: "Try it", color: "#6a3a8c" },
  { key: "studio-posture", name: "Studio checkout · Posture support", scene: "counter", hue: 210, brand: "Plumbline", line: "Posture aids for long desk days.", offer: "Free fit guide with any support", cta: "Get the guide", color: "#17707f" },
];

export const MORE_LAUNCHING_INTAKE = "And more launching soon.";
