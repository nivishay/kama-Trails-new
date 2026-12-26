// Building a formatter is slow (tables format hundreds of prices), so one is shared.
const HEBREW_NUMBER = new Intl.NumberFormat("he-IL");

/** Format a shekel amount as "180 ₪" (integer when whole), matching the POC. */
export function formatPrice(amount: number): string {
  const rounded = Number.isInteger(amount) ? amount : Math.round(amount);
  return `${HEBREW_NUMBER.format(rounded)} ₪`;
}
