// Errors from the Black Canyon RPCs. The RPCs raise short Hebrew messages that never contain
// customer data, so those are safe to show; anything else (a raw constraint name, a network
// failure) gets a generic message instead.

const POSTGRES_CHECK_VIOLATION = "23514";
const POSTGRES_NO_DATA_FOUND = "P0002";
const HEBREW_LETTER = /[֐-׿]/;
const GENERIC_MESSAGE = "אירעה שגיאה. נסו שוב.";

export class BlackCanyonError extends Error {
  constructor(
    message: string,
    readonly code: string | undefined,
  ) {
    super(message);
    this.name = "BlackCanyonError";
  }
}

/** The message safe to show an admin for `error`. */
export function userMessage(error: unknown): string {
  if (!(error instanceof BlackCanyonError)) return GENERIC_MESSAGE;
  const isValidationError =
    error.code === POSTGRES_CHECK_VIOLATION ||
    error.code === POSTGRES_NO_DATA_FOUND;
  return isValidationError && HEBREW_LETTER.test(error.message)
    ? error.message
    : GENERIC_MESSAGE;
}
