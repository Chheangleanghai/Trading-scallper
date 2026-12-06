import { createHash, timingSafeEqual } from "node:crypto";

export function secretMatches(supplied: unknown, expected: string): boolean {
  if (typeof supplied !== "string" || supplied.length > 256) return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(supplied), hash(expected));
}
