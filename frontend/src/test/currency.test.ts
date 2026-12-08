import { describe, expect, it } from "vitest";
import { formatInr } from "@/utils/currency";

describe("formatInr", () => {
  it("formats integer paise into INR currency strings", () => {
    expect(formatInr(0)).toBe("₹0.00");
    expect(formatInr(50)).toBe("₹0.50");
    expect(formatInr(149900)).toBe("₹1,499.00");
    expect(formatInr(12345600)).toBe("₹1,23,456.00");
  });
});
