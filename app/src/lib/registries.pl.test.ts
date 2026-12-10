import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COUNTRY_SOURCE,
  lookupById,
  pkdToNaceCode,
  plRecord,
  searchRegistries,
} from "./registries";

vi.mock("server-only", () => ({}));

// Recorded fixture from https://api-krs.ms.gov.pl/api/krs/OdpisAktualny/0000028860?rejestr=P&format=json
const POLAND_KRS_FIXTURE = {
  odpis: {
    naglowekA: {
      rejestr: "RejP",
      numerKRS: "0000028860",
      dataRejestracjiWKRS: "19.07.2001",
    },
    dane: {
      dzial1: {
        danePodmiotu: {
          nazwa: "ORLEN SPÓŁKA AKCYJNA",
        },
        siedzibaIAdres: {
          siedziba: {
            miejscowosc: "PŁOCK",
          },
          adres: {
            ulica: "CHEMIKÓW",
            nrDomu: "7",
            miejscowosc: "PŁOCK",
            kodPocztowy: "09-411",
          },
          adresStronyInternetowej: "WWW.ORLEN.PL",
        },
      },
      dzial3: {
        przedmiotDzialalnosci: {
          przedmiotPrzewazajacejDzialalnosci: [
            {
              opis: "WYTWARZANIE I PRZETWARZANIE PRODUKTÓW RAFINACJI ROPY NAFTOWEJ",
              kodDzial: "19",
              kodKlasa: "20",
              kodPodklasa: "Z",
            },
          ],
        },
      },
    },
  },
};

describe("Poland KRS open API", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("maps COUNTRY_SOURCE 616 and translates PKD codes to NACE sectors", () => {
    expect(COUNTRY_SOURCE[616]).toBe("pl");
    expect(pkdToNaceCode({ kodDzial: "19", kodKlasa: "20" })).toBe("1920");
    expect(pkdToNaceCode({ kodDzial: "20", kodKlasa: "1" })).toBe("2010");

    const rec = plRecord(POLAND_KRS_FIXTURE, "P");
    expect(rec).toMatchObject({
      key: "pl:0000028860",
      source: "pl",
      registry: "National Court Register (KRS Poland)",
      id: "0000028860",
      idLabel: "KRS",
      country: 616,
      founded: "2001-07-19",
      sector: "Manufacturing",
      website: "https://WWW.ORLEN.PL",
      active: true,
    });
  });

  it("supports searchRegistries (padded KRS number) and lookupById('pl', krs)", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("api-krs.ms.gov.pl/api/krs/OdpisAktualny/0000028860")) {
        return Response.json(POLAND_KRS_FIXTURE);
      }
      if (url.includes("api.gleif.org")) {
        return Response.json({ data: [] });
      }
      return new Response("", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const search = await searchRegistries("28860", 616);
    expect(search.failed).toEqual([]);
    expect(search.results[0]?.key).toBe("pl:0000028860");

    const byName = await searchRegistries("Orlen", 616);
    expect(byName.results).toEqual([]);

    const lookedUp = await lookupById("pl", "0000028860");
    expect(lookedUp?.id).toBe("0000028860");
    expect(lookedUp?.country).toBe(616);
  });
});
