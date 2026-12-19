import { describe, expect, it } from "vitest";
import { parseGroomingPackageMetadata } from "../server/services/grooming-package-row.js";

describe("parseGroomingPackageMetadata", () => {
  it("maps the grooming sheet's single, package, and per-visit prices to the correct fields", () => {
    const values = [
      "Grooming Subscription", "Bath & Dry", "GROOM-PKG-WEEKDAY-BATHDRY-4-CAT", "2026-11-11", "4", "Cats",
      "₹1,099", "₹4,396", "₹3,399", "₹850", "23%",
    ];

    expect(parseGroomingPackageMetadata(values, values[0] ?? "")).toMatchObject({
      originalPrice: 1099,
      packageMrp: 4396,
      pricePerVisit: 850,
      savingsPercent: 23,
      availability: "Weekdays",
    });
  });
});
