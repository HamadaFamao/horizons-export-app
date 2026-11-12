// Support both the current cooldown RPC and responses that include a total.
export function nextViewCount(current, result) {
  const previous = Number.isFinite(Number(current)) ? Number(current) : 0;
  if (!result?.success) return previous;
  if (result.view_count != null && Number.isFinite(Number(result.view_count))) {
    return Number(result.view_count);
  }
  return previous + (result.incremented === true ? 1 : 0);
}
