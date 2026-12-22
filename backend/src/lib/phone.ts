/**
 * Normalize a Bangladeshi mobile number to 01XXXXXXXXX.
 * Accepts 01..., 8801..., +8801... with optional spaces/dashes.
 * Returns null when the number is not a valid BD mobile number.
 */
export function normalizeBdPhone(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "");
  let local: string;
  if (/^\+8801[3-9]\d{8}$/.test(digits)) local = "0" + digits.slice(4);
  else if (/^8801[3-9]\d{8}$/.test(digits)) local = "0" + digits.slice(3);
  else if (/^01[3-9]\d{8}$/.test(digits)) local = digits;
  else return null;
  return local;
}
