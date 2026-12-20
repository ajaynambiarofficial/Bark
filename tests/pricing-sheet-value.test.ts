import { describe, expect, it } from "vitest";
import { sheetAmount } from "../server/services/pricing-sheet-value.js";

describe("sheetAmount", () => {
  it("parses formatted rupee prices and percentages", () => {
    expect(sheetAmount("₹1,099.00")).toBe(1099);
    expect(sheetAmount("23%")).toBe(23);
    expect(sheetAmount("₹0.00")).toBe(0);
  });

  it("rejects labels and empty cells instead of turning them into zero-priced services", () => {
    expect(sheetAmount("MRP (₹)")).toBeNull();
    expect(sheetAmount("SKU Code")).toBeNull();
    expect(sheetAmount(" ")).toBeNull();
  });
});
