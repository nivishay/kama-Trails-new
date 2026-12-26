// Money helpers. The DB stores numeric(10,2) ILS; PostgREST hands it to us as a JS number. Doing
// sums on floats drifts (0.1 + 0.2), so pure logic adds up INTEGER AGOROT and rounds once at the
// edge. A missing amount is "not set" (null) — never 0.

const AGOROT_PER_SHEKEL = 100;

export function toAgorot(amount: number): number {
  return Math.round(amount * AGOROT_PER_SHEKEL);
}

export function fromAgorot(agorot: number): number {
  return agorot / AGOROT_PER_SHEKEL;
}

/** Sum ILS amounts exactly. */
export function sumShekels(amounts: readonly number[]): number {
  return fromAgorot(
    amounts.reduce((total, amount) => total + toAgorot(amount), 0),
  );
}

// Building a formatter is slow (tables format hundreds of amounts), so they are shared.
const WHOLE_SHEKELS = new Intl.NumberFormat("he-IL", {
  maximumFractionDigits: 2,
});
const SHEKELS_AND_AGOROT = new Intl.NumberFormat("he-IL", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "₪1,500" — agorot are shown only when there are any ("₪1,234.50"). */
export function ils(amount: number): string {
  const hasAgorot = toAgorot(amount) % AGOROT_PER_SHEKEL !== 0;
  const formatter = hasAgorot ? SHEKELS_AND_AGOROT : WHOLE_SHEKELS;
  return `₪${formatter.format(amount)}`;
}
