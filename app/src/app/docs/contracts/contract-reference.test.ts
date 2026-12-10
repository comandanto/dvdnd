import { describe, expect, it } from "vitest";
import { CONTRACT_REFERENCE } from "./contract-reference.generated";

describe("CONTRACT_REFERENCE", () => {
  it("contains all five Soroban contracts with non-empty metadata", () => {
    expect(CONTRACT_REFERENCE).toHaveLength(5);
    const names = CONTRACT_REFERENCE.map((c) => c.name);
    expect(names).toEqual(
      expect.arrayContaining(["registry", "gate", "offering", "vault", "timelock"]),
    );

    for (const contract of CONTRACT_REFERENCE) {
      expect(contract.title.length).toBeGreaterThan(0);
      expect(contract.functions.length).toBeGreaterThan(0);
      for (const fn of contract.functions) {
        expect(fn.name.length).toBeGreaterThan(0);
        expect(fn.returnType.length).toBeGreaterThan(0);
        expect(fn.auth.length).toBeGreaterThan(0);
      }
    }
  });

  it("includes events and errors across the contract suite", () => {
    const totalEvents = CONTRACT_REFERENCE.reduce((acc, c) => acc + c.events.length, 0);
    const totalErrors = CONTRACT_REFERENCE.reduce((acc, c) => acc + c.errors.length, 0);
    expect(totalEvents).toBeGreaterThan(0);
    expect(totalErrors).toBeGreaterThan(0);
  });
});
