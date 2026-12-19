export interface GroomingPackagePricing {
  sessions: number;
  individualPrice: number;
  packageMrp: number;
  perVisitPrice: number;
  savingsPercent: number;
}

function numeric(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function groomingPackagePricing(metadata: Record<string, unknown>, packagePrice: number): GroomingPackagePricing {
  const sessions = numeric(metadata.sessions) || 1;
  const individualPrice = numeric(metadata.originalPrice);
  const packageMrp = numeric(metadata.packageMrp) || individualPrice * sessions;
  const savingsPercent = packageMrp > packagePrice ? Math.round((1 - packagePrice / packageMrp) * 100) : 0;

  return {
    sessions,
    individualPrice,
    packageMrp,
    perVisitPrice: numeric(metadata.pricePerVisit) || packagePrice / sessions,
    savingsPercent,
  };
}
