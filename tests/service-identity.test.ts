import { describe, expect, it } from "vitest";
import { serviceIdentity } from "../server/services/service-identity.js";

describe("serviceIdentity", () => {
  it("matches old single-pet SKUs to a sheet service listed for dogs and cats", () => {
    const canonical = serviceIdentity("Anti-Rabies Vaccination (ARV) — Dog/Cat");
    expect(serviceIdentity("Anti-Rabies Vaccination (ARV) — Dog")).toBe(canonical);
    expect(serviceIdentity("Anti-Rabies Vaccination (ARV) — Cat")).toBe(canonical);
  });

  it("normalizes spacing and dash style when comparing service names", () => {
    expect(serviceIdentity(" Neutering (male) — Cat ")).toBe(serviceIdentity("Neutering (male) - Cat"));
  });
});
