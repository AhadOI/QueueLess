/** Formats a token number, e.g. ("A", 7) → "A007". Grows beyond 3 digits if needed. */
export function formatTokenNumber(prefix: string, sequence: number): string {
  return `${prefix}${String(sequence).padStart(3, '0')}`;
}
