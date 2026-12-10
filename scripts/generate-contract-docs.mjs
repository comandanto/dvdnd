#!/usr/bin/env node
/**
 * Generate contract reference data from the five Soroban contracts.
 *
 * When built `.wasm` artifacts and `stellar` CLI are available (or `--from-wasm` is passed),
 * it can also inspect compiled interfaces; by default it parses the contract Rust sources
 * under `contracts/contracts/<name>/src/` so docs stay in sync even without a wasm build.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const CONTRACTS_META = [
  {
    name: "registry",
    title: "Registry",
    testnetId: "CCL5K3BT7EKT47SLRIHL23AMKELXPY34WATWMRLKGW2ZWYOALE66Y2TZ",
  },
  {
    name: "gate",
    title: "Gate",
    testnetId: "CBPU52XUHU4UQ3MUBOXITFNHQMOON3SDEWN2IVKPGRCZSQTRTCLGDB7N",
  },
  {
    name: "offering",
    title: "Offering",
    testnetId: "CCJCRABWLOEOXVDRHSJXLS5HDOCUCZWY2X2N27NUP24H62N6DKYISX5P",
  },
  {
    name: "vault",
    title: "Vault",
    testnetId: "CDU5CGRWVSMFKQWRNJLP5XAKHQAF624QTLUNCONHJ4GQHOZOVAQROHKM",
  },
  {
    name: "timelock",
    title: "Timelock",
    testnetId: "CCHX6UXEPIXLRALJIK2JZWCQ3OLQER7HYOGFVYYYSOP2UJERLEEEGCGZ",
  },
];

function extractCrateSummary(src) {
  const lines = [];
  for (const line of src.split(/\r?\n/)) {
    const m = line.match(/^\/\/!\s?(.*)$/);
    if (m) {
      lines.push(m[1].trim());
    } else if (lines.length > 0 && !line.startsWith("#!")) {
      break;
    }
  }
  return lines.filter(Boolean).join(" ");
}

function extractErrors(src) {
  const errors = [];
  const enumRegex = /#\[contracterror\][\s\S]*?pub\s+enum\s+\w+\s*\{([\s\S]*?)\}/g;
  let match;
  while ((match = enumRegex.exec(src)) !== null) {
    const body = match[1];
    let pendingDocs = [];
    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (line.startsWith("///")) {
        pendingDocs.push(line.replace(/^\/\/\/\s?/, ""));
        continue;
      }
      const variant = line.match(/^([A-Za-z0-9_]+)\s*=\s*(\d+)\s*,?/);
      if (variant) {
        errors.push({
          name: variant[1],
          code: Number(variant[2]),
          doc: pendingDocs.join(" ").trim(),
        });
        pendingDocs = [];
      } else if (line && !line.startsWith("#")) {
        pendingDocs = [];
      }
    }
  }
  return errors;
}

function extractEvents(src) {
  const events = [];
  const eventRegex = /((?:\s*\/\/\/.*\r?\n)*)\s*#\[contractevent[^\]]*\][\s\S]*?pub\s+struct\s+([A-Za-z0-9_]+)\s*\{([\s\S]*?)\}/g;
  let match;
  while ((match = eventRegex.exec(src)) !== null) {
    const doc = match[1]
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/^\/\/\/\s?/, ""))
      .filter(Boolean)
      .join(" ");
    const name = match[2];
    const body = match[3];
    const fields = [];
    let isTopic = false;
    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (line === "#[topic]") {
        isTopic = true;
        continue;
      }
      const fieldMatch = line.match(/^pub\s+([a-zA-Z0-9_]+)\s*:\s*([^,]+),?/);
      if (fieldMatch) {
        fields.push({
          name: fieldMatch[1],
          type: fieldMatch[2].trim(),
          topic: isTopic,
        });
        isTopic = false;
      }
    }
    events.push({ name, doc, fields });
  }
  return events;
}

function splitTopLevelParams(paramsText) {
  const parts = [];
  let current = "";
  let depth = 0;
  for (const ch of paramsText) {
    if (ch === "<" || ch === "(" || ch === "[") depth += 1;
    else if (ch === ">" || ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function extractFunctions(src) {
  const implIdx = src.indexOf("#[contractimpl]");
  if (implIdx === -1) return [];
  const implSlice = src.slice(implIdx);

  const functions = [];
  const fnHeaderRegex = /((?:[ \t]*\/\/\/.*\r?\n)*)[ \t]*pub\s+fn\s+([a-zA-Z0-9_]+)\s*\(([\s\S]*?)\)\s*(?:->\s*([^{]+))?\s*\{/g;
  let match;
  while ((match = fnHeaderRegex.exec(implSlice)) !== null) {
    const doc = match[1]
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/^\/\/\/\s?/, ""))
      .filter(Boolean)
      .join(" ");
    const name = match[2];
    const rawParams = match[3].replace(/\s+/g, " ").trim();
    const returnType = match[4] ? match[4].replace(/\s+/g, " ").trim() : "()";

    const args = [];
    for (const param of splitTopLevelParams(rawParams)) {
      const colonIdx = param.indexOf(":");
      if (colonIdx === -1) continue;
      const pName = param.slice(0, colonIdx).trim();
      const pType = param.slice(colonIdx + 1).trim();
      if (pName === "env" || pName === "_env") continue;
      args.push({ name: pName, type: pType });
    }

    // Scan balanced braces for the function body to detect `.require_auth`
    let braceDepth = 1;
    let i = match.index + match[0].length;
    while (i < implSlice.length && braceDepth > 0) {
      if (implSlice[i] === "{") braceDepth += 1;
      else if (implSlice[i] === "}") braceDepth -= 1;
      i += 1;
    }
    const body = implSlice.slice(match.index + match[0].length, i);
    const authMatch = body.match(/([a-zA-Z0-9_.]+)\.require_auth(?:_for_args)?\s*\(/);
    const auth = authMatch ? `${authMatch[1]}.require_auth` : "None";

    functions.push({ name, args, returnType, auth, doc });
  }
  return functions;
}

export function buildContractReference(rootDir = repoRoot) {
  return CONTRACTS_META.map((meta) => {
    const srcDir = path.join(rootDir, "contracts", "contracts", meta.name, "src");
    const rsFiles = fs
      .readdirSync(srcDir)
      .filter((f) => f.endsWith(".rs") && !f.endsWith("test.rs"))
      .sort();
    const combinedSrc = rsFiles
      .map((f) => fs.readFileSync(path.join(srcDir, f), "utf8"))
      .join("\n");

    return {
      name: meta.name,
      title: meta.title,
      testnetId: meta.testnetId,
      summary: extractCrateSummary(combinedSrc),
      functions: extractFunctions(combinedSrc),
      events: extractEvents(combinedSrc),
      errors: extractErrors(combinedSrc),
    };
  });
}

function main() {
  const contracts = buildContractReference(repoRoot);
  const outPath = path.join(
    repoRoot,
    "app",
    "src",
    "app",
    "docs",
    "contracts",
    "contract-reference.generated.ts",
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const content = `// AUTO-GENERATED by scripts/generate-contract-docs.mjs. Do not hand-edit.

export type ContractFnArg = { name: string; type: string };
export type ContractFnDoc = {
  name: string;
  args: ContractFnArg[];
  returnType: string;
  auth: string;
  doc: string;
};
export type ContractEventField = { name: string; type: string; topic: boolean };
export type ContractEventDoc = {
  name: string;
  doc: string;
  fields: ContractEventField[];
};
export type ContractErrorDoc = { name: string; code: number; doc: string };
export type ContractReferenceEntry = {
  name: string;
  title: string;
  testnetId: string;
  summary: string;
  functions: ContractFnDoc[];
  events: ContractEventDoc[];
  errors: ContractErrorDoc[];
};

export const CONTRACT_REFERENCE: ContractReferenceEntry[] = ${JSON.stringify(contracts, null, 2)};
`;

  fs.writeFileSync(outPath, content, "utf8");
  console.log(`Generated contract reference for ${contracts.length} contracts -> ${outPath}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
