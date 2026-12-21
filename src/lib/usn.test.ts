import { describe, expect, it } from "vitest";
import { collegeIdSchema } from "./auth";
import { describeUsnProblem, isValidUsn, parseUsn } from "./usn";

// Mirrors server/tests/test_usn.py so both sides accept exactly the same set.
const VALID = [
  "1BY24CS308",
  "1TD24CS097",
  "1TE26ECE1200",
  "1BY25IS001",
  "1TD26ME999",
  "1BY24CSE1000",
  "1TE25AIML1150",
  "1by24cs308",
  " 1BY24 CS308 ",
];

const INVALID = [
  "",
  "1BY23CS308",
  "1BY27CS308",
  "1XX24CS308",
  "1BM24CS308",
  "1BY24XY308",
  "1BY24CS000",
  "1BY24CS08",
  "1BY24CS0308",
  "1BY24CS1201",
  "1BY24CS1300",
  "1BY24CS12000",
  "1BY24308",
  "1BY24CS",
];

describe("USN validation", () => {
  it.each(VALID)("accepts %s", (usn) => {
    expect(isValidUsn(usn)).toBe(true);
    expect(describeUsnProblem(usn)).toBeNull();
  });

  it.each(INVALID)("rejects %s", (usn) => {
    expect(isValidUsn(usn)).toBe(false);
    expect(describeUsnProblem(usn)).toEqual(expect.any(String));
  });

  it("parses the parts of a USN", () => {
    expect(parseUsn("1te26ece1200")).toEqual({
      usn: "1TE26ECE1200",
      college: "1TE",
      batchYear: 2026,
      branchCode: "ECE",
      branchName: "Electronics & Communication Engineering",
      roll: 1200,
    });
  });

  it("names the part that is wrong", () => {
    expect(describeUsnProblem("1XX24CS308")).toMatch(/start with 1BY, 1TD, 1TE/);
    expect(describeUsnProblem("1BY23CS308")).toMatch(/year/i);
    expect(describeUsnProblem("1BY24XY308")).toMatch(/branch code/);
    expect(describeUsnProblem("1BY24CS1201")).toMatch(/001 and 1200/);
  });

  it("normalises through the form schema", () => {
    expect(collegeIdSchema.parse("1by24cs308")).toBe("1BY24CS308");
    expect(collegeIdSchema.safeParse("1BY24CS1201").success).toBe(false);
  });
});
