// BMSIT&M University Seat Number (USN) rules.
// Shape: <college code><admission year><branch code><roll number>, e.g. 1BY24CS308.
// Keep in sync with server/app/usn.py — both sides must accept exactly the same set.

export const USN_COLLEGE_CODES = ["1BY", "1TD", "1TE"] as const;
export const USN_YEARS = ["24", "25", "26"] as const;

/** Branch codes accepted in a USN, mapped to the department they denote. */
export const USN_BRANCHES: Record<string, string> = {
  CS: "Computer Science & Engineering",
  CSE: "Computer Science & Engineering",
  IS: "Information Science & Engineering",
  ISE: "Information Science & Engineering",
  EC: "Electronics & Communication Engineering",
  ECE: "Electronics & Communication Engineering",
  EE: "Electrical & Electronics Engineering",
  EEE: "Electrical & Electronics Engineering",
  ET: "Electronics & Telecommunication Engineering",
  ETE: "Electronics & Telecommunication Engineering",
  TE: "Electronics & Telecommunication Engineering",
  ME: "Mechanical Engineering",
  MECH: "Mechanical Engineering",
  CV: "Civil Engineering",
  CIV: "Civil Engineering",
  AI: "Artificial Intelligence & Machine Learning",
  AIML: "Artificial Intelligence & Machine Learning",
  AD: "Artificial Intelligence & Data Science",
  CB: "Computer Science & Business Systems",
  CSBS: "Computer Science & Business Systems",
  CD: "Computer Science & Engineering (Data Science)",
  CI: "Computer Science & Engineering (AI & ML)",
  CY: "Computer Science & Engineering (Cyber Security)",
  IC: "Computer Science & Engineering (IoT & Cyber Security)",
};

export const USN_MAX_ROLL = 1200;
export const USN_HINT = "1BY24CS308";

const branchAlternation = Object.keys(USN_BRANCHES)
  .sort((a, b) => b.length - a.length)
  .join("|");

// Roll number: three digits 001–999, or four digits 1000–1200.
const ROLL_PATTERN = "(?!000)\\d{3}|1[01]\\d{2}|1200";
const USN_ROLL_REGEX = new RegExp(`^(?:${ROLL_PATTERN})$`);

export const USN_REGEX = new RegExp(
  `^(${USN_COLLEGE_CODES.join("|")})(${USN_YEARS.join("|")})(${branchAlternation})(${ROLL_PATTERN})$`,
);

export interface ParsedUsn {
  usn: string;
  college: (typeof USN_COLLEGE_CODES)[number];
  batchYear: number;
  branchCode: string;
  branchName: string;
  roll: number;
}

export function normalizeUsn(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

export function parseUsn(raw: string): ParsedUsn | null {
  const usn = normalizeUsn(raw);
  const m = USN_REGEX.exec(usn);
  if (!m) return null;
  const [, college, year, branchCode, roll] = m;
  return {
    usn,
    college: college as ParsedUsn["college"],
    batchYear: 2000 + Number(year),
    branchCode: branchCode!,
    branchName: USN_BRANCHES[branchCode!]!,
    roll: Number(roll),
  };
}

export function isValidUsn(raw: string): boolean {
  return parseUsn(raw) !== null;
}

export type UsnSegmentState = "empty" | "partial" | "ok" | "bad";
export interface UsnSegment {
  key: "college" | "year" | "branch" | "roll";
  label: string;
  value: string;
  state: UsnSegmentState;
}

function prefixState(value: string, options: readonly string[]): UsnSegmentState {
  if (!value) return "empty";
  if (options.includes(value)) return "ok";
  return options.some((o) => o.startsWith(value)) ? "partial" : "bad";
}

/** Splits a USN that is still being typed into its four parts, each with its own state. */
export function segmentUsn(raw: string): UsnSegment[] {
  const s = normalizeUsn(raw);
  const college = s.slice(0, 3);
  const year = s.slice(3, 5);
  const tail = s.slice(5);
  const branch = /^[A-Z]*/.exec(tail)![0];
  const roll = tail.slice(branch.length);

  const collegeState = prefixState(college, USN_COLLEGE_CODES);
  const yearState = prefixState(year, USN_YEARS);
  const branchState = prefixState(branch, Object.keys(USN_BRANCHES));
  let rollState: UsnSegmentState = "empty";
  if (roll) {
    if (USN_ROLL_REGEX.test(roll)) rollState = "ok";
    else if (/^\d{1,2}$/.test(roll)) rollState = "partial";
    else rollState = "bad";
  }

  return [
    { key: "college", label: "College", value: college, state: collegeState },
    { key: "year", label: "Batch", value: year, state: yearState },
    { key: "branch", label: "Branch", value: branch, state: branchState },
    { key: "roll", label: "Roll no.", value: roll, state: rollState },
  ];
}

/**
 * Explains the first thing wrong with a USN, so the form can say more than "invalid".
 * Returns null when the USN is valid.
 */
export function describeUsnProblem(raw: string): string | null {
  const usn = normalizeUsn(raw);
  if (!usn) return "Enter your USN";
  if (isValidUsn(usn)) return null;

  const college = usn.slice(0, 3);
  if (!(USN_COLLEGE_CODES as readonly string[]).includes(college)) {
    return `USN must start with ${USN_COLLEGE_CODES.join(", ")}`;
  }
  const year = usn.slice(3, 5);
  if (!(USN_YEARS as readonly string[]).includes(year)) {
    return `Admission year must be ${USN_YEARS.join(", ")} (e.g. ${USN_HINT})`;
  }
  const rest = usn.slice(5);
  const branchMatch = /^([A-Z]+)(\d*)$/.exec(rest);
  if (!branchMatch) return `Use the format ${USN_HINT}`;
  const [, branch, digits] = branchMatch;
  if (!USN_BRANCHES[branch!]) {
    return `“${branch}” isn't a BMSIT&M branch code (try CS, ECE, IS, ME…)`;
  }
  if (!digits) return "Add your roll number after the branch code";
  if (digits.length < 3) return "Roll number needs at least three digits (e.g. 008)";
  return `Roll number must be between 001 and ${USN_MAX_ROLL}`;
}
