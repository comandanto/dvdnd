import { Addr, Callout, DocHeader, DocPager } from "@/components/docs";
import { CONTRACT_REFERENCE, type ContractReferenceEntry } from "./contract-reference.generated";

export const metadata = { title: "Contract reference" };

function formatArgs(args: { name: string; type: string }[]): string {
  return args.map((a) => `${a.name}: ${a.type}`).join(", ");
}

function ContractSection({ entry }: { entry: ContractReferenceEntry }) {
  return (
    <section id={entry.name}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <h2>{entry.title}</h2>
        {entry.testnetId ? (
          <Addr id={entry.testnetId} kind="contract" />
        ) : (
          <span className="small">Testnet ID configured via deploy</span>
        )}
      </div>
      {entry.summary && <p>{entry.summary}</p>}

      {entry.functions.length > 0 && (
        <>
          <h3>Entrypoints ({entry.functions.length})</h3>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Function</th>
                  <th>Signature</th>
                  <th>Auth</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {entry.functions.map((fn) => (
                  <tr key={fn.name}>
                    <td>
                      <code>{fn.name}</code>
                    </td>
                    <td>
                      <code>
                        ({formatArgs(fn.args)}) -&gt; {fn.returnType}
                      </code>
                    </td>
                    <td>{fn.auth}</td>
                    <td>{fn.doc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {entry.events.length > 0 && (
        <>
          <h3>Events ({entry.events.length})</h3>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Fields</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {entry.events.map((ev) => (
                  <tr key={ev.name}>
                    <td>
                      <code>{ev.name}</code>
                    </td>
                    <td>
                      <code>
                        {ev.fields
                          .map((f) => `${f.topic ? "[topic] " : ""}${f.name}: ${f.type}`)
                          .join(", ")}
                      </code>
                    </td>
                    <td>{ev.doc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {entry.errors.length > 0 && (
        <>
          <h3>Errors ({entry.errors.length})</h3>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {entry.errors.map((err) => (
                  <tr key={`${err.code}-${err.name}`}>
                    <td>
                      <code>{err.code}</code>
                    </td>
                    <td>
                      <code>{err.name}</code>
                    </td>
                    <td>{err.doc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export default function ContractReferencePage() {
  return (
    <>
      <DocHeader slug="contracts" />

      <Callout title="Generated from compiled Wasm + Rust auth">
        Functions, arguments, return types, events, and errors are generated
        from the compiled Soroban <code>.wasm</code> interfaces (
        <code>node scripts/generate-contract-docs.mjs --from-wasm</code>) so
        the reference cannot drift from deployed artifacts. Auth requirements
        are not stored in the Soroban wasm spec, so they and the crate
        summaries are read from the Rust sources under{" "}
        <code>contracts/contracts/</code>, with testnet IDs read from{" "}
        <code>app/src/lib/config.ts</code> and{" "}
        <code>app/src/app/docs/governance/page.tsx</code>.
      </Callout>

      <nav
        aria-label="Contracts"
        style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}
      >
        {CONTRACT_REFERENCE.map((c) => (
          <a key={c.name} href={`#${c.name}`}>
            {c.title}
          </a>
        ))}
      </nav>

      {CONTRACT_REFERENCE.map((entry) => (
        <ContractSection key={entry.name} entry={entry} />
      ))}

      <DocPager slug="contracts" />
    </>
  );
}
