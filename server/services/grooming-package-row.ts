import { sheetAmount } from "./pricing-sheet-value.js";

export function parseGroomingPackageMetadata(values: string[], sourceCategory: string): Record<string, unknown> {
  const savings = sheetAmount(values[10] ?? "") ?? 0;
  return {
    sourceCategory,
    packageService: values[1] ?? "",
    effectiveDate: values[3] ?? "",
    sessions: values[4] ?? "",
    petType: values[5] ?? "",
    originalPrice: sheetAmount(values[6] ?? ""),
    packageMrp: sheetAmount(values[7] ?? ""),
    pricePerVisit: sheetAmount(values[9] ?? ""),
    savingsPercent: Math.round((savings > 0 && savings <= 1 ? savings * 100 : savings) * 10) / 10,
    availability: /anyday/i.test(sourceCategory) ? "Any day" : "Weekdays",
  };
}
