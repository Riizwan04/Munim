import { describe, expect, it } from "vitest";
import { cleanCode, codeLooksComplete, passwordIssues, passwordOk } from "../src";

describe("password rules", () => {
  it("needs 10 characters, a letter and a number", () => {
    expect(passwordIssues("abc")).toEqual(["length", "digit"]);
    expect(passwordIssues("1234567890123")).toContain("letter");
    expect(passwordIssues("abcdefghijkl")).toEqual(["digit"]);
    expect(passwordOk("Raju-Shop-2026")).toBe(true);
  });
  it("refuses easy ones and ones built from the email", () => {
    expect(passwordIssues("Password12345")).toContain("common");
    expect(passwordIssues("aaaaaaaaaaaa")).toContain("common");
    expect(passwordIssues("sanadirizwan1X", "sanadirizwan1@gmail.com")).toContain("common");
    expect(passwordOk("Blue7-Cement-Truck")).toBe(true);
  });
  it("cleans a typed code", () => {
    expect(cleanCode(" 123 456 ")).toBe("123456"); expect(codeLooksComplete("12345")).toBe(false); expect(codeLooksComplete("123 456")).toBe(true);
  });
});
