import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COUNTRY_SOURCE,
  eeRecord,
  lookupById,
  searchRegistries,
} from "./registries";

vi.mock("server-only", () => ({}));

// Recorded fixture from https://ariregister.rik.ee/eng/api/autocomplete?q=Wise
const ESTONIA_FIXTURE = {
  status: "OK",
  data: [
    {
      company_id: 9000144159,
      reg_code: 12924838,
      name: "Wise Estonia OÜ",
      historical_names: [],
      status: "R",
      legal_address: "Harju maakond, Tallinn, Nõmme linnaosa, Kurni tn 3-2",
      zip_code: "11624",
      legal_form: "5",
      url: "https://ariregister.rik.ee/eng/company/12924838/Wise-Estonia-OÜ",
    },
    {
      company_id: 9000139416,
      reg_code: 12880006,
      name: "Wise Diagnostics OÜ",
      historical_names: [],
      status: "R",
      legal_address: "Pärnu maakond, Pärnu linn, Pärnu linn, Kuninga tn 5-8",
      zip_code: "80011",
      legal_form: "5",
      url: "https://ariregister.rik.ee/eng/company/12880006/Wise-Diagnostics-OÜ",
    },
  ],
};

describe("Estonia e-Business Register", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("maps COUNTRY_SOURCE 233 to ee and normalizes autocomplete records", () => {
    expect(COUNTRY_SOURCE[233]).toBe("ee");
    const rec = eeRecord({
      ...ESTONIA_FIXTURE.data[0],
      founded: "2015-10-05",
      emtak: "6201",
    });
    expect(rec).toMatchObject({
      key: "ee:12924838",
      source: "ee",
      registry: "Estonian e-Business Register",
      id: "12924838",
      idLabel: "Reg. code",
      name: "Wise Estonia OÜ",
      country: 233,
      city: "Tallinn",
      address: "Harju maakond, Tallinn, Nõmme linnaosa, Kurni tn 3-2",
      sector: "Software",
      activity: "6201",
      founded: "2015-10-05",
      active: true,
    });
    expect(eeRecord(ESTONIA_FIXTURE.data[1]).city).toBe("Pärnu");
  });

  it("supports searchRegistries (country=233) and lookupById('ee', regCode)", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("ariregister.rik.ee")) {
        return Response.json(ESTONIA_FIXTURE);
      }
      if (url.includes("api.gleif.org")) {
        return Response.json({ data: [] });
      }
      return new Response("", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const search = await searchRegistries("Wise Estonia", 233);
    expect(search.failed).toEqual([]);
    expect(search.results.some((r) => r.key === "ee:12924838")).toBe(true);

    const lookedUp = await lookupById("ee", "12924838");
    expect(lookedUp).not.toBeNull();
    expect(lookedUp?.name).toBe("Wise Estonia OÜ");
    expect(lookedUp?.country).toBe(233);
  });
});
