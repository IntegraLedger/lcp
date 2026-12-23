import { refused } from "./refusal.js";

/**
 * The JSON text that these bytes are in UTF-8. A byte-order mark at its start is kept, so that LCP-Core's `readJson`
 * refuses it.
 */
export function jsonText(bytes: Uint8Array, name: string): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (error) {
    throw refused("not-json", `${name}'s bytes are not UTF-8`, error);
  }
}
