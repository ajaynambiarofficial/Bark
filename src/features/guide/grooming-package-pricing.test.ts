import { describe, expect, it } from "vitest";
import { groomingPackagePricing } from "./grooming-package-pricing";

describe("groomingPackagePricing", () => {
  it("keeps single visit MRP separate from package MRP", () => {
    expect(groomingPackagePricing({
      sessions: "4",
      originalPrice: 1099,
      packageMrp: 4396,
      pricePerVisit: 850,
    }, 3399)).toEqual({
      sessions: 4,
      individualPrice: 1099,
      packageMrp: 4396,
      perVisitPrice: 850,
      savingsPercent: 23,
    });
  });

  it("supports existing package records without an explicit package MRP", () => {
    expect(groomingPackagePricing({ sessions: 4, originalPrice: 1099 }, 3399).packageMrp).toBe(4396);
  });
});
