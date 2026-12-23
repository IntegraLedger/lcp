import { object } from "./members.js";
import { refused } from "./refusal.js";

/**
 * What the request of an MPP charge says by its method. One that splits its amount between several accounts is refused:
 * an act pays one, and whoever read only the first would pay another charge than was asked for.
 */
export function detailsOf(request: unknown): Record<string, unknown> {
  const details = object(object(request, "the request")["methodDetails"], "request.methodDetails");
  if (details["splits"] !== undefined) {
    throw refused("not-this-pairing", "request.methodDetails.splits names other accounts to be paid");
  }
  return details;
}

/** What stands where H does in a request. */
export function placeOfHash(value: unknown, path: string): unknown {
  if (value === undefined) {
    throw refused("no-hash", `${path}, where H is, is not there`);
  }
  return value;
}
