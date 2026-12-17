import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { CONTRACT_REFERENCE } from "./contract-reference.generated";

const REPO_ROOT = path.resolve(process.cwd(), "..");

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

  it("matches Rust source function lists and compiled wasm specs when present", async () => {
    const genUrl = pathToFileURL(
      path.join(REPO_ROOT, "scripts", "generate-contract-docs.mjs"),
    ).href;
    const { buildContractReference, findWasmPath, inspectWasmInterface } = await import(
      /* @vite-ignore */ genUrl
    );
    const fromSource = await buildContractReference(REPO_ROOT, { fromWasm: false });

    for (const entry of CONTRACT_REFERENCE) {
      const srcEntry = fromSource.find((c: { name: string }) => c.name === entry.name);
      expect(srcEntry).toBeDefined();

      const generatedNames = entry.functions.map((f) => f.name).sort();
      const sourceNames = srcEntry.functions.map((f: { name: string }) => f.name).sort();
      expect(generatedNames).toEqual(sourceNames);

      if (findWasmPath(REPO_ROOT, entry.name)) {
        const wasmSpec = await inspectWasmInterface(REPO_ROOT, entry.name);
        const wasmNames = wasmSpec.functions.map((f: { name: string }) => f.name).sort();
        expect(wasmNames).toEqual(sourceNames);
        expect(generatedNames).toEqual(wasmNames);
      }
    }
  });
});
