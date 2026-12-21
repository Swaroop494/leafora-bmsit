import { describe, expect, it } from "vitest";
import { isRealDate, studentLoginSchema, toIsoDate } from "@/lib/auth";

const base = {
  college_id: "1by24cs308",
  dobDay: "17",
  dobMonth: "4",
  dobYear: "2006",
  id_card_number: " BMS-2024-0308 ",
};

describe("student sign-in form", () => {
  it("accepts a typed USN, any real DOB and any ID card number", () => {
    const parsed = studentLoginSchema.parse(base);
    expect(parsed.college_id).toBe("1BY24CS308");
    expect(parsed.id_card_number).toBe("BMS-2024-0308");
    expect(toIsoDate(parsed.dobDay, parsed.dobMonth, parsed.dobYear)).toBe("2006-04-17");
  });

  it("rejects only dates that don't exist", () => {
    expect(isRealDate(30, 2, 2006)).toBe(false);
    expect(isRealDate(29, 2, 2004)).toBe(true);
    expect(studentLoginSchema.safeParse({ ...base, dobDay: "31", dobMonth: "4" }).success).toBe(
      false,
    );
    const next = String(new Date().getFullYear() + 1);
    expect(studentLoginSchema.safeParse({ ...base, dobYear: next }).success).toBe(true);
  });

  it("accepts a USN in any format", () => {
    expect(studentLoginSchema.parse({ ...base, college_id: " hello " }).college_id).toBe("HELLO");
    expect(studentLoginSchema.safeParse({ ...base, college_id: "   " }).success).toBe(false);
    expect(studentLoginSchema.safeParse({ ...base, college_id: "X".repeat(17) }).success).toBe(
      false,
    );
  });

  it("requires every field", () => {
    for (const key of ["college_id", "dobDay", "dobMonth", "dobYear", "id_card_number"] as const) {
      expect(studentLoginSchema.safeParse({ ...base, [key]: "" }).success).toBe(false);
    }
  });
});
