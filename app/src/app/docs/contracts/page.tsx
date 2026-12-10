import { Addr, Callout, DocHeader, DocPager } from "@/components/docs";
import { CONTRACT_REFERENCE, type ContractReferenceEntry } from "./contract-reference.generated";

function formatArgs(args: { name: string; type: string }[]): string {
  return args.map((a) => `${a.name}: ${a.type}`).join(", ");
}

function ContractSection({ entry }: { entry: ContractReferenceEntry }) {
  return (
    <section id={entry.name} className="mt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-semibold">{entry.title}</h2>
        {entry.testnetId ? (
          <Addr id={entry.testnetId} kind="contract" />
        ) : (
          <span className="text-xs text-muted-foreground">Testnet ID configured via deploy</span>
        )}
      </div>
      {entry.summary && <p className="mt-2 text-sm text-muted-foreground">{entry.summary}</p>}

      {entry.functions.length > 0 && (
        <>
          <h3 className="mt-5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Entrypoints ({entry.functions.length})
          </h3>
          <div className="table-wrap mt-2">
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
          <h3 className="mt-5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Events ({entry.events.length})
          </h3>
          <div className="table-wrap mt-2">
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
          <h3 className="mt-5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Errors ({entry.errors.length})
          </h3>
          <div className="table-wrap mt-2">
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
    <article className="doc">
      <DocHeader slug="contracts" />

      <Callout title="Generated from Rust sources">
        This reference is generated from the Soroban contract crates under{" "}
        <code>contracts/contracts/</code> and testnet addresses in{" "}
        <code>app/src/lib/config.ts</code>. Run{" "}
        <code>node scripts/generate-contract-docs.mjs</code> to refresh it.
      </Callout>

      <nav aria-label="Contracts" className="mt-6 flex flex-wrap gap-3 text-sm">
        {CONTRACT_REFERENCE.map((c) => (
          <a key={c.name} href={`#${c.name}`} className="underline underline-offset-4">
            {c.title}
          </a>
        ))}
      </nav>

      {CONTRACT_REFERENCE.map((entry) => (
        <ContractSection key={entry.name} entry={entry} />
      ))}

      <DocPager slug="contracts" />
    </article>
  );
}
