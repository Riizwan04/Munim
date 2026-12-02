import { describe, expect, it } from "vitest";
import { routeCommand, type AssistCtx } from "../src/assistant";

const ctx: AssistCtx = {
  materials: [],
  parties: [
    { id: "s1", name: "Sunil", nicknames: [], sites: [], kind: "customer" },
    { id: "b1", name: "Brick Co", nicknames: [], sites: [], kind: "supplier" },
  ],
  drivers: [{ id: "d1", name: "Ganesh" }],
};
const r = (t: string, c: Partial<AssistCtx> = {}) => routeCommand(t, { ...ctx, ...c });

describe("Jarvis opens every screen", () => {
  it.each([
    ["open suppliers list", "suppliers"], ["suppliers kholo", "suppliers"], ["सप्लायर की लिस्ट खोलो", "suppliers"],
    ["open customers", "customers"], ["open daily book", "book"], ["daily book kholo", "book"], ["डेली बुक खोलो", "book"],
    ["open rickshaws", "rickshaws"], ["रिक्शा खोलो", "rickshaws"], ["open own truck", "truck"], ["truck dikhao", "truck"],
    ["open reports", "reports"], ["items dikhao", "items"], ["open settings", "settings"], ["open reminders", "reminders"], ["go home", "parties"],
  ])("%s → %s", (text, screen) => { expect(r(text)).toEqual({ kind: "goto", screen }); });
  it("questions about suppliers are still answers, not navigation", () => {
    expect(r("how much do we owe suppliers")).toEqual({ kind: "query", q: "totalOwe" });
    expect(r("which supplier do we owe the most")).toEqual({ kind: "query", q: "topOwe" });
  });
});
describe("a person's pages", () => {
  it("open Sunil, Sunil's statement, supplier statement falls back to his page (in Dialogue)", () => {
    expect(r("open Sunil")).toEqual({ kind: "open", partyId: "s1" });
    expect(r("open Sunil statement")).toEqual({ kind: "statement", partyId: "s1" });
    expect(r("Sunil ka hisab dikhao")).toEqual({ kind: "statement", partyId: "s1" });
    expect(r("open Brick Co statement")).toEqual({ kind: "statement", partyId: "b1" });
  });
});
describe("trips and rickshaw payments open a form", () => {
  it("add a trip today: truck / rickshaw / ask", () => {
    expect(r("add a truck trip today")).toMatchObject({ kind: "form", form: "truckTrip" });
    expect(r("add a rickshaw trip")).toMatchObject({ kind: "form", form: "rickshawTrip" });
    expect(r("lets add a trip today")).toMatchObject({ kind: "needTripKind" });
    expect(r("lets add a trip today", { screenHint: "truck" })).toMatchObject({ kind: "form", form: "truckTrip" });
    expect(r("ek trip add karo", { screenHint: "rickshaws" })).toMatchObject({ kind: "form", form: "rickshawTrip" });
  });
  it("Ganesh rickshaw 2 trips Sunil 300 → rickshaw trip; paid Ganesh 500 cash → rickshaw payment", () => {
    expect(r("Ganesh rickshaw 2 trips Sunil 300")).toMatchObject({ kind: "form", form: "rickshawTrip" });
    expect(r("paid Ganesh rickshaw 500 cash")).toMatchObject({ kind: "form", form: "rickshawPay" });
    expect(r("Ganesh ko 500 diya cash")).toMatchObject({ kind: "form", form: "rickshawPay" });
  });
  it("while a trip form is open, a sentence with numbers fills it; opening another screen still works", () => {
    expect(r("from Taloja plant 200 bags Waddi to Sunil", { formHint: "truckTrip" })).toMatchObject({ kind: "form", form: "truckTrip" });
    expect(r("open reports", { formHint: "truckTrip" })).toEqual({ kind: "goto", screen: "reports" });
  });
  it("Hindi / Marathi / Hinglish phrases", () => {
    expect(r("ट्रक का फेरा जोड़ो")).toMatchObject({ kind: "form", form: "truckTrip" });
    expect(r("रिक्शा की ट्रिप जोड़ो")).toMatchObject({ kind: "form", form: "rickshawTrip" });
    expect(r("रिक्षाची फेरी जोडा")).toMatchObject({ kind: "form", form: "rickshawTrip" });
    expect(r("aaj ka truck trip likho")).toMatchObject({ kind: "form", form: "truckTrip" });
    expect(r("सप्लायर लिस्ट दिखाओ")).toEqual({ kind: "goto", screen: "suppliers" });
    expect(r("रिक्शा खोलो")).toEqual({ kind: "goto", screen: "rickshaws" });
  });
});
