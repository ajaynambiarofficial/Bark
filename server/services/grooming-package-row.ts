function amount(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseGroomingPackageMetadata(values: string[], sourceCategory: string): Record<string, unknown> {
  const savings = amount(values[10] ?? "") ?? 0;
  return {
    sourceCategory,
    packageService: values[1] ?? "",
    effectiveDate: values[3] ?? "",
    sessions: values[4] ?? "",
    petType: values[5] ?? "",
    originalPrice: amount(values[6] ?? ""),
    packageMrp: amount(values[7] ?? ""),
    pricePerVisit: amount(values[9] ?? ""),
    savingsPercent: Math.round((savings > 0 && savings <= 1 ? savings * 100 : savings) * 10) / 10,
    availability: /anyday/i.test(sourceCategory) ? "Any day" : "Weekdays",
  };
}
