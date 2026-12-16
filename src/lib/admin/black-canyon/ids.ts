const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for a canonical UUID string. Guards URL params before they reach a query. */
export function isUuidLike(value: string): boolean {
  return UUID_PATTERN.test(value);
}
