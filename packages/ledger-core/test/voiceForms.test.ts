import { describe, expect, it } from "vitest";
import { formPrompt, parseRickshawPayLite, parseRickshawTripLite, parseTruckLite, sanitizeFormDraft, type FormCtx } from "../src/voiceForms";

const o: FormCtx = { today: "2026-12-01", shopName: "R.R Enterprises", drivers: [{ id: "d1", name: "Ganesh" }, { id: "d2", name: "Ram Singh" }],
  parties: [{ id: "c1", name: "Sunil", nicknames: [], sites: [{ id: "s1", name: "Moira" }], kind: "customer" }, { id: "c2", name: "Rahul Traders", nicknames: [], sites: [], kind: "customer" }] };

describe("truck trip by rules", () => {
  it("plant, quantity, cement type, customer, drop point, date", () => {
    expect(parseTruckLite("from Taloja plant 200 bags Waddi 53 to Sunil at Moira today", o)).toEqual({ date: "2026-12-01", plant: "Taloja", quantity: 200, unit: "bag", cementType: "Waddi 53", dropTo: "Sunil", partyId: "c1", dropPoint: "Moira" });
  });
  it("delivered at our shop → the shop's name; costs", () => {
    const d = parseTruckLite("trip from Ultratech plant 150 bags OPC to the shop diesel 3000 toll 200", o);
    expect(d).toMatchObject({ plant: "Ultratech", quantity: 150, unit: "bag", dropTo: "R.R Enterprises", diesel: 3000, toll: 200 });
  });
  it("blank stays blank", () => { expect(parseTruckLite("add a truck trip", o)).toEqual({}); });
});
describe("rickshaw by rules", () => {
  it("Ganesh 2 trips Sunil 300", () => { expect(parseRickshawTripLite("Ganesh rickshaw 2 trips Sunil 300", o)).toEqual({ driverId: "d1", rows: [{ trips: 2, partyId: "c1", customer: "Sunil", fare: 300 }] }); });
  it("two rows in one sentence", () => {
    const d = parseRickshawTripLite("Ganesh 1 trip Sunil 150 and 2 trips Rahul Traders 400", o);
    expect(d.rows).toEqual([{ trips: 1, partyId: "c1", customer: "Sunil", fare: 150 }, { trips: 2, partyId: "c2", customer: "Rahul Traders", fare: 400 }]);
  });
  it("payment: driver, amount and mode", () => { expect(parseRickshawPayLite("paid Ganesh rickshaw 500 cash", o)).toEqual({ driverId: "d1", amount: 500, mode: "cash" }); expect(parseRickshawPayLite("Ram Singh ko 1,200 upi", o)).toEqual({ driverId: "d2", amount: 1200, mode: "upi" }); });
});
describe("the model's JSON is always checked", () => {
  it("unknown ids, bad dates, junk units and negative money are dropped", () => {
    const d = sanitizeFormDraft("truckTrip", { date: "tomorrow", plant: "Taloja", quantity: "200", unit: "Bags", partyId: "nope", dropTo: "Sunil", diesel: -5, evil: "x" }, o);
    expect(d).toEqual({ form: "truckTrip", draft: { plant: "Taloja", quantity: 200, unit: "bag", dropTo: "Sunil", partyId: "c1" } });
    expect(sanitizeFormDraft("rickshawPay", { driverId: "zzz", driverName: "ram singh", amount: 100, mode: "bitcoin" }, o)).toEqual({ form: "rickshawPay", draft: { driverId: "d2", amount: 100 } });
    expect(sanitizeFormDraft("rickshawTrip", { rows: [{ customer: "Sunil", fare: 100, trips: 2.4 }, {}] }, o)).toEqual({ form: "rickshawTrip", draft: { rows: [{ partyId: "c1", customer: "Sunil", fare: 100, trips: 2 }] } });
    expect(sanitizeFormDraft("truckTrip", "text", o)).toBeNull();
  });
  it("the prompt lists the customers and drivers with ids", () => { expect(formPrompt("rickshawTrip", o)).toContain("d1 = Ganesh"); expect(formPrompt("truckTrip", o)).toContain("c1 = Sunil"); });
});
