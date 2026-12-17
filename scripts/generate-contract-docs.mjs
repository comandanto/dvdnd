/**
 * Generate contract reference data from the five Soroban contracts.
 *
 * By default it parses the contract Rust sources under `contracts/contracts/<name>/src/`
 * and reads testnet contract IDs from `app/src/lib/config.ts` (and `timelock` from
 * `app/src/app/docs/governance/page.tsx`) so docs stay in sync without requiring a wasm build.
 * Passing `--from-wasm` inspects the compiled `.wasm` `contractspecv0` section
 * (functions, arguments, return types, events, and errors) via `@stellar/stellar-sdk`
 * and merges `auth` requirements from the Rust sources (since auth is not in the wasm spec).
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const CONTRACT_NAMES = [
  { name: "registry", title: "Registry" },
  { name: "gate", title: "Gate" },
  { name: "offering", title: "Offering" },
  { name: "vault", title: "Vault" },
  { name: "timelock", title: "Timelock" },
];

function loadTestnetContractIds(rootDir) {
  const ids = {};
  const configPath = path.join(rootDir, "app", "src", "lib", "config.ts");
  if (fs.existsSync(configPath)) {
    const configSrc = fs.readFileSync(configPath, "utf8");
    const testnetBlock = configSrc.match(/testnet:\s*\{[\s\S]*?contracts:\s*\{([\s\S]*?)\}/)?.[1] ?? "";
    for (const m of testnetBlock.matchAll(/([a-zA-Z0-9_]+)\s*:\s*"(C[A-Z2-7]{55})"/g)) {
      ids[m[1]] = m[2];
    }
  }

  const govPath = path.join(rootDir, "app", "src", "app", "docs", "governance", "page.tsx");
  if (!ids.timelock && fs.existsSync(govPath)) {
    const govSrc = fs.readFileSync(govPath, "utf8");
    const timelockMatch = govSrc.match(/const\s+TIMELOCK\s*=\s*"(C[A-Z2-7]{55})"/);
    if (timelockMatch) ids.timelock = timelockMatch[1];
  }

  return ids;
}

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

function extractImplBlock(src) {
  const implIdx = src.indexOf("#[contractimpl]");
  if (implIdx === -1) return null;
  const openBrace = src.indexOf("{", implIdx);
  if (openBrace === -1) return null;

  let depth = 1;
  let i = openBrace + 1;
  while (i < src.length && depth > 0) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") depth -= 1;
    i += 1;
  }
  return src.slice(openBrace + 1, i - 1);
}

function detectAuth(body) {
  const callExprMatch = body.match(
    /([a-zA-Z0-9_.]+(?:\([^)]*\))?)\.require_auth(?:_for_args)?\s*\(/,
  );
  if (callExprMatch) {
    const cleanTarget = callExprMatch[1].replace(/\([^)]*\)/g, "");
    return `${cleanTarget}.require_auth`;
  }
  if (/\brequire_admin\s*\(/.test(body)) {
    return "admin.require_auth";
  }
  return "None";
}

function extractFunctions(src) {
  const implSlice = extractImplBlock(src);
  if (!implSlice) return [];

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

    // Scan balanced braces strictly for this function body and jump regex past it
    let braceDepth = 1;
    let i = match.index + match[0].length;
    while (i < implSlice.length && braceDepth > 0) {
      if (implSlice[i] === "{") braceDepth += 1;
      else if (implSlice[i] === "}") braceDepth -= 1;
      i += 1;
    }
    const body = implSlice.slice(match.index + match[0].length, i);
    fnHeaderRegex.lastIndex = i;

    functions.push({ name, args, returnType, auth: detectAuth(body), doc });
  }
  return functions;
}

export function findWasmPath(rootDir, name) {
  const candidates = [
    path.join(rootDir, "contracts", "target", "wasm32v1-none", "release", `${name}.wasm`),
    path.join(rootDir, "contracts", "target", "wasm32-unknown-unknown", "release", `${name}.wasm`),
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

function loadStellarContractSdk(rootDir) {
  const appPkg = path.join(rootDir, "app", "package.json");
  const req = createRequire(fs.existsSync(appPkg) ? appPkg : import.meta.url);
  return req("@stellar/stellar-sdk").contract;
}

function formatWasmSpecType(raw) {
  const t = raw && typeof raw.toJSON === "function" ? raw.toJSON() : raw;
  if (!t) return "()";
  if (typeof t === "string") {
    const primitives = {
      void: "()",
      timepoint: "Timepoint",
      duration: "Duration",
      bytes: "Bytes",
      string: "String",
      symbol: "Symbol",
      address: "Address",
      muxed_address: "MuxedAddress",
      muxedAddress: "MuxedAddress",
      val: "Val",
    };
    return primitives[t] ?? t;
  }
  if (t.bytes_n) return `BytesN<${t.bytes_n.n}>`;
  if (t.bytesN) return `BytesN<${t.bytesN.n}>`;
  if (t.option) return `Option<${formatWasmSpecType(t.option.value_type ?? t.option.valueType)}>`;
  if (t.vec) return `Vec<${formatWasmSpecType(t.vec.element_type ?? t.vec.elementType)}>`;
  if (t.map) {
    return `Map<${formatWasmSpecType(t.map.key_type ?? t.map.keyType)}, ${formatWasmSpecType(t.map.value_type ?? t.map.valueType)}>`;
  }
  if (t.tuple) {
    const vals = t.tuple.value_types ?? t.tuple.valueTypes ?? [];
    return `(${vals.map(formatWasmSpecType).join(", ")})`;
  }
  if (t.result) {
    return `Result<${formatWasmSpecType(t.result.ok_type ?? t.result.okType)}, ${formatWasmSpecType(t.result.error_type ?? t.result.errorType)}>`;
  }
  if (t.udt) return String(t.udt.name);
  return JSON.stringify(t);
}

export async function inspectWasmInterface(rootDir, name) {
  const wasmPath = findWasmPath(rootDir, name);
  if (!wasmPath) {
    throw new Error(`Missing compiled wasm for ${name}. Run stellar contract build inside contracts/ first.`);
  }
  const contract = loadStellarContractSdk(rootDir);
  const wasmBytes = fs.readFileSync(wasmPath);
  const spec = await contract.Spec.fromWasm(wasmBytes);

  const functions = spec.funcs().map((fn) => {
    const json = typeof fn.toJSON === "function" ? fn.toJSON() : fn;
    const inputs = json.inputs ?? fn.inputs ?? [];
    const outputs = json.outputs ?? fn.outputs ?? [];
    const returnType =
      outputs.length === 0
        ? "()"
        : outputs.length === 1
          ? formatWasmSpecType(outputs[0])
          : `(${outputs.map(formatWasmSpecType).join(", ")})`;

    return {
      name: String(json.name ?? fn.name),
      args: inputs.map((input) => ({
        name: String(input.name),
        type: formatWasmSpecType(input.type),
      })),
      returnType,
      doc: String(json.doc ?? fn.doc ?? "").trim(),
    };
  });

  const events = spec.events().map((ev) => {
    const json = typeof ev.toJSON === "function" ? ev.toJSON() : ev;
    const params = json.params ?? ev.params ?? [];
    return {
      name: String(json.name ?? ev.name),
      doc: String(json.doc ?? ev.doc ?? "").trim(),
      fields: params.map((p) => ({
        name: String(p.name),
        type: formatWasmSpecType(p.type),
        topic: String(p.location) === "topic_list",
      })),
    };
  });

  const errors = spec
    .errorCases()
    .map((err) => {
      const json = typeof err.toJSON === "function" ? err.toJSON() : err;
      return {
        name: String(json.name ?? err.name),
        code: Number(json.value ?? err.value),
        doc: String(json.doc ?? err.doc ?? "").trim(),
      };
    })
    .sort((a, b) => a.code - b.code);

  return { functions, events, errors };
}

export async function buildContractReference(rootDir = repoRoot, options = {}) {
  const testnetIds = loadTestnetContractIds(rootDir);
  const entries = [];

  for (const meta of CONTRACT_NAMES) {
    const srcDir = path.join(rootDir, "contracts", "contracts", meta.name, "src");
    const rsFiles = fs
      .readdirSync(srcDir)
      .filter((f) => f.endsWith(".rs") && !f.endsWith("test.rs"))
      .sort();
    const combinedSrc = rsFiles
      .map((f) => fs.readFileSync(path.join(srcDir, f), "utf8"))
      .join("\n");

    const sourceFunctions = extractFunctions(combinedSrc);
    const sourceEvents = extractEvents(combinedSrc);
    const sourceErrors = extractErrors(combinedSrc);

    let functions = sourceFunctions;
    let events = sourceEvents;
    let errors = sourceErrors;

    if (options.fromWasm) {
      const wasmSpec = await inspectWasmInterface(rootDir, meta.name);
      const sourceFnMap = new Map(sourceFunctions.map((f) => [f.name, f]));
      const sourceOrder = new Map(sourceFunctions.map((f, idx) => [f.name, idx]));
      const sourceEvMap = new Map(sourceEvents.map((e) => [e.name, e]));
      const sourceErrMap = new Map(sourceErrors.map((e) => [e.code, e]));

      functions = [...wasmSpec.functions]
        .sort((a, b) => {
          const ia = sourceOrder.get(a.name) ?? Number.MAX_SAFE_INTEGER;
          const ib = sourceOrder.get(b.name) ?? Number.MAX_SAFE_INTEGER;
          return ia !== ib ? ia - ib : a.name.localeCompare(b.name);
        })
        .map((fn) => {
          const srcFn = sourceFnMap.get(fn.name);
          return {
            name: fn.name,
            args: fn.args,
            returnType: fn.returnType,
            auth: srcFn?.auth ?? "None",
            doc: fn.doc || srcFn?.doc || "",
          };
        });

      events = wasmSpec.events.map((ev) => ({
        name: ev.name,
        doc: ev.doc || sourceEvMap.get(ev.name)?.doc || "",
        fields: ev.fields,
      }));

      errors = wasmSpec.errors.map((err) => ({
        name: err.name,
        code: err.code,
        doc: err.doc || sourceErrMap.get(err.code)?.doc || "",
      }));
    }

    entries.push({
      name: meta.name,
      title: meta.title,
      testnetId: testnetIds[meta.name] ?? "",
      summary: extractCrateSummary(combinedSrc),
      functions,
      events,
      errors,
    });
  }

  return entries;
}

async function main() {
  const fromWasm = process.argv.includes("--from-wasm");
  const contracts = await buildContractReference(repoRoot, { fromWasm });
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
