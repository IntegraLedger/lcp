import { list, object } from "./members.js";
import { refused } from "./refusal.js";

/**
 * What the request of an MPP charge says by its method. One that splits its amount between several accounts is refused:
 * an act pays one, and whoever read only the first would pay another charge than was asked for.
 */
export function detailsOf(request: unknown): Record<string, unknown> {
  const details = object(object(request, "the request")["methodDetails"], "request.methodDetails");
  onePayee(details["splits"], "request.methodDetails.splits");
  return details;
}

/** Refuses a list of other accounts that a payment is split between. An empty one splits nothing. */
export function onePayee(splits: unknown, path: string): void {
  if (splits !== undefined && list(splits, path).length > 0) {
    throw refused("not-this-pairing", `${path} names other accounts to be paid`);
  }
}

/** What stands where H does in a request. */
export function placeOfHash(value: unknown, path: string): unknown {
  if (value === undefined) {
    throw refused("no-hash", `${path}, where H is, is not there`);
  }
  return value;
}
