import {
  canonicalJson,
  decodeBase64,
  encodeBase64,
  hashesEqual,
  readHashHex,
  readJson,
  readLegalContext,
  writeHashHex,
  writeLegalContext,
} from "@integraledger/lcp-core";

/**
 * An error whose `code` is the fixed word that names the refusal. A refusal raised by LCP-Core carries LCP-Core's word.
 * The message explains it and is not fixed.
 */
function refused(code: "wrong-type" | "wrong-version" | "already-placed" | "disagree" | "not-json", message: string, cause?: unknown): Error {
  return Object.assign(new Error(message, cause === undefined ? undefined : { cause }), { code });
}

/** The x402 version these messages are. */
export const X402_VERSION = 2;

/** Where H and the link to the ATR ride in an x402 message. */
export const PLACES = {
  /** Members of every `accepts[].extra` of a PaymentRequired, echoed in a PaymentPayload's `accepted.extra`. */
  extra: { hash: "atrHash", legalContextUrl: "legalContextUrl" },
  /** The key of the entry in the top-level `extensions` map of a PaymentRequired and a PaymentPayload. */
  extension: "legalContext",
} as const;

/** The JSON Schema inlined as the `schema` of the `legalContext` extension entry. */
export const LEGAL_CONTEXT_SCHEMA = {
  type: "object",
  properties: {
    type: { type: "string" },
    value: { type: "string" },
    legalContextUrl: { type: "string", format: "uri" },
  },
  required: ["type", "value", "legalContextUrl"],
} as const;

/** The HTTP headers that carry a PaymentRequired and a PaymentPayload. */
export const HEADERS = { paymentRequired: "PAYMENT-REQUIRED", paymentSignature: "PAYMENT-SIGNATURE" } as const;

export interface ResourceInfo {
  url: string;
  description?: string;
  mimeType?: string;
  serviceName?: string;
  tags?: string[];
  iconUrl?: string;
}

export interface PaymentRequirements {
  scheme: string;
  network: string;
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra?: Record<string, unknown>;
}

export interface Extension {
  info: Record<string, unknown>;
  schema: Record<string, unknown>;
}

export interface PaymentRequired {
  x402Version: 2;
  error?: string;
  resource: ResourceInfo;
  accepts: PaymentRequirements[];
  extensions?: Record<string, Extension>;
}

export interface PaymentPayload {
  x402Version: 2;
  resource?: ResourceInfo;
  accepted: PaymentRequirements;
  payload: Record<string, unknown>;
  extensions?: Record<string, Extension>;
}

/** H and the link to the ATR, as read from a message. */
export interface ReadLegalContext {
  hash: Uint8Array;
  legalContextUrl: string;
}

type JsonObject = Record<string, unknown>;

function object(value: unknown, path: string): JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw refused("wrong-type", `${path} is not an object`);
  }
  return value as JsonObject;
}

function string(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw refused("wrong-type", `${path} is not a string`);
  }
  return value;
}

function version(message: JsonObject, path: string): void {
  if (message["x402Version"] !== X402_VERSION) {
    throw refused("wrong-version", `${path}.x402Version is ${String(message["x402Version"])}, not ${X402_VERSION}`);
  }
}

function requirements(value: unknown, path: string): PaymentRequirements {
  const entry = object(value, path);
  for (const name of ["scheme", "network", "amount", "asset", "payTo"]) {
    string(entry[name], `${path}.${name}`);
  }
  if (typeof entry["maxTimeoutSeconds"] !== "number") {
    throw refused("wrong-type", `${path}.maxTimeoutSeconds is not a number`);
  }
  if (entry["extra"] !== undefined) {
    object(entry["extra"], `${path}.extra`);
  }
  return entry as unknown as PaymentRequirements;
}

function extensions(message: JsonObject, path: string): void {
  if (message["extensions"] !== undefined) {
    const map = object(message["extensions"], `${path}.extensions`);
    for (const [key, entry] of Object.entries(map)) {
      const extension = object(entry, `${path}.extensions.${key}`);
      object(extension["info"], `${path}.extensions.${key}.info`);
      object(extension["schema"], `${path}.extensions.${key}.schema`);
    }
  }
}

function resource(value: unknown, path: string): void {
  string(object(value, path)["url"], `${path}.url`);
}

function paymentRequired(value: unknown): PaymentRequired {
  const message = object(value, "PaymentRequired");
  version(message, "PaymentRequired");
  resource(message["resource"], "PaymentRequired.resource");
  if (!Array.isArray(message["accepts"])) {
    throw refused("wrong-type", "PaymentRequired.accepts is not an array");
  }
  message["accepts"].forEach((entry, i) => requirements(entry, `PaymentRequired.accepts[${i}]`));
  extensions(message, "PaymentRequired");
  return message as unknown as PaymentRequired;
}

function paymentPayload(value: unknown): PaymentPayload {
  const message = object(value, "PaymentPayload");
  version(message, "PaymentPayload");
  if (message["resource"] !== undefined) {
    resource(message["resource"], "PaymentPayload.resource");
  }
  requirements(message["accepted"], "PaymentPayload.accepted");
  object(message["payload"], "PaymentPayload.payload");
  extensions(message, "PaymentPayload");
  return message as unknown as PaymentPayload;
}

/** H and the link from the legalContext extension, or null where its reference is of a type not recognised. */
function fromExtension(message: JsonObject, path: string): ReadLegalContext | null {
  const map = object(message["extensions"], `${path}.extensions`);
  const entry = object(map[PLACES.extension], `${path}.extensions.${PLACES.extension}`);
  return readLegalContext(entry["info"]);
}

function agreeWithExtra(found: ReadLegalContext, extra: unknown, path: string): void {
  const members = object(extra, path);
  const hash = readHashHex(string(members[PLACES.extra.hash], `${path}.${PLACES.extra.hash}`));
  const url = string(members[PLACES.extra.legalContextUrl], `${path}.${PLACES.extra.legalContextUrl}`);
  if (!hashesEqual(hash, found.hash)) {
    throw refused("disagree", `${path}.${PLACES.extra.hash} is not the H in the legalContext extension`);
  }
  if (url !== found.legalContextUrl) {
    throw refused("disagree", `${path}.${PLACES.extra.legalContextUrl} is not the link in the legalContext extension`);
  }
}

/**
 * A copy of the PaymentRequired with H and the link to the ATR placed in every `accepts[].extra` and in the
 * `legalContext` extension. A message that already holds any of those members is refused.
 */
export function placeLegalContext(message: PaymentRequired, h: Uint8Array, legalContextUrl: string): PaymentRequired {
  // Each level the placing changes is copied, and nothing deeper is: the message is never changed, at any depth.
  const placed = { ...paymentRequired(message) };
  const info = writeLegalContext(h, legalContextUrl);
  placed.accepts = placed.accepts.map((entry, i) => {
    const extra = entry.extra ?? {};
    for (const name of Object.values(PLACES.extra)) {
      if (name in extra) {
        throw refused("already-placed", `PaymentRequired.accepts[${i}].extra already holds ${name}`);
      }
    }
    return {
      ...entry,
      extra: { ...extra, [PLACES.extra.hash]: writeHashHex(h), [PLACES.extra.legalContextUrl]: legalContextUrl },
    };
  });
  const map = placed.extensions ?? {};
  if (PLACES.extension in map) {
    throw refused("already-placed", `PaymentRequired.extensions already holds ${PLACES.extension}`);
  }
  placed.extensions = {
    ...map,
    [PLACES.extension]: { info: { ...info }, schema: structuredClone(LEGAL_CONTEXT_SCHEMA) as unknown as JsonObject },
  };
  return placed;
}

/**
 * H and the link to the ATR from a PaymentRequired. Every place must hold them, and all must agree. Where the
 * legalContext extension holds a reference of a type not recognised, it is ignored (LCP §8.2) and the result is null.
 */
export function readPaymentRequired(message: unknown): ReadLegalContext | null {
  const checked = paymentRequired(message);
  const found = fromExtension(checked as unknown as JsonObject, "PaymentRequired");
  if (found === null) {
    return null;
  }
  checked.accepts.forEach((entry, i) => agreeWithExtra(found, entry.extra, `PaymentRequired.accepts[${i}].extra`));
  return found;
}

/**
 * H and the link to the ATR from a PaymentPayload. Every place must hold them, and all must agree. Where the
 * legalContext extension holds a reference of a type not recognised, it is ignored (LCP §8.2) and the result is null.
 */
export function readPaymentPayload(message: unknown): ReadLegalContext | null {
  const checked = paymentPayload(message);
  const found = fromExtension(checked as unknown as JsonObject, "PaymentPayload");
  if (found === null) {
    return null;
  }
  agreeWithExtra(found, checked.accepted.extra, "PaymentPayload.accepted.extra");
  return found;
}

function encodeHeader(message: unknown): string {
  return encodeBase64(new TextEncoder().encode(canonicalJson(message)));
}

/**
 * The message in a header value. Its JSON is read as LCP-Core's readJson reads it, so a byte-order mark at its start,
 * a whole number too large to be held exactly and a member named twice are refused.
 */
function decodeHeader(value: string): unknown {
  const bytes = decodeBase64(value);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (error) {
    throw refused("not-json", "the header's bytes are not UTF-8", error);
  }
  return readJson(text);
}

/** The PAYMENT-REQUIRED header value: base64 of the message's JSON. */
export function encodePaymentRequiredHeader(message: PaymentRequired): string {
  return encodeHeader(paymentRequired(message));
}

/** A PaymentRequired from a PAYMENT-REQUIRED header value. */
export function decodePaymentRequiredHeader(value: string): PaymentRequired {
  return paymentRequired(decodeHeader(value));
}

/** The PAYMENT-SIGNATURE header value: base64 of the message's JSON. */
export function encodePaymentSignatureHeader(message: PaymentPayload): string {
  return encodeHeader(paymentPayload(message));
}

/** A PaymentPayload from a PAYMENT-SIGNATURE header value. */
export function decodePaymentSignatureHeader(value: string): PaymentPayload {
  return paymentPayload(decodeHeader(value));
}
