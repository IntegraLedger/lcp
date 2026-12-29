// The Payment authentication scheme of HTTP (MPP): where H and the link to the ATR ride in a challenge and a
// credential.
import {
  canonicalJson,
  decodeBase64Url,
  encodeBase64Url,
  readHashHex,
  readJson,
  writeHashHex,
} from "@integraledger/lcp-core";
import type { ReadLegalContext } from "../../shared/legal-context.js";
import { object, string } from "../../shared/members.js";
import { refused, shown } from "../../shared/refusal.js";
import { jsonText } from "../../shared/text.js";

export type { ReadLegalContext };

/** The HTTP authentication scheme of the Payment protocol. */
export const SCHEME = "Payment";

/** The HTTP fields that carry a challenge and a credential, and the one a challenge can select for the credential. */
export const HEADERS = {
  challenge: "WWW-Authenticate",
  credential: "Authorization",
  alternateCredential: "Payment-Authorization",
} as const;

/**
 * Where H and the link to the ATR ride in the Payment protocol's messages: members of the challenge's `opaque` map,
 * echoed unchanged in a credential's `challenge`.
 */
export const PLACES = { opaque: { hash: "atrHash", legalContextUrl: "legalContextUrl" } } as const;

/** A Payment challenge's parameters. `request` and `opaque` are their base64url text, as the challenge carries them. */
export interface Challenge {
  id: string;
  realm: string;
  method: string;
  intent: string;
  request: string;
  description?: string;
  opaque?: string;
  digest?: string;
  expires?: string;
  header?: "Payment-Authorization";
}

/** A Payment credential: the challenge echoed, the method's payload, and the payer's identifier where it gives one. */
export interface Credential {
  challenge: Challenge;
  payload: Record<string, unknown>;
  source?: string;
}

type JsonObject = Record<string, unknown>;

/** The challenge's parameters, in the order a challenge is written. The first five are required. */
const PARAMETERS = [
  "id",
  "realm",
  "method",
  "intent",
  "request",
  "description",
  "opaque",
  "digest",
  "expires",
  "header",
] as const;
const REQUIRED = 5;

const METHOD_FORM = /^[a-z]+$/;
const INTENT_FORM = /^[A-Za-z0-9-]+$/;
const BASE64URL_FORM = /^[A-Za-z0-9_-]+$/;
const TOKEN_FORM = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const DATE_TIME_FORM =
  /^([0-9]{4})-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])[Tt]([01][0-9]|2[0-3]):[0-5][0-9]:([0-5][0-9]|60)(\.[0-9]+)?([Zz]|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$/;

/** An RFC 3339 date-time, with a day that its month has. */
function dateTime(value: unknown, path: string): string {
  const text = string(value, path);
  const parts = DATE_TIME_FORM.exec(text);
  if (parts === null) {
    throw refused("bad-form", `${path} is not an RFC 3339 date-time: ${text}`);
  }
  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] as number;
  if (Number(parts[3]) > days) {
    throw refused("bad-form", `${path} names a day its month does not have: ${text}`);
  }
  return text;
}

/** The JSON value in base64url text whose JSON is in its JCS (RFC 8785) form. Any other spelling is refused. */
function decodeCanonical(value: unknown, path: string): unknown {
  const json = jsonText(decodeBase64Url(string(value, path)), path);
  const decoded = readJson(json);
  if (canonicalJson(decoded) !== json) {
    throw refused("bad-form", `${path}'s JSON is not in its JCS (RFC 8785) form`);
  }
  return decoded;
}

function stringMap(value: unknown, path: string): Record<string, string> {
  const map = object(value, path);
  for (const [key, member] of Object.entries(map)) {
    string(member, `${path}.${key}`);
  }
  return map as Record<string, string>;
}

function encodeCanonical(value: unknown): string {
  return encodeBase64Url(new TextEncoder().encode(canonicalJson(value)));
}

/** A challenge's parameters, each checked. Members that are not parameters are left as they are. */
function challenge(value: unknown, path: string): Challenge {
  const checked = object(value, path);
  for (const name of PARAMETERS.slice(0, REQUIRED)) {
    string(checked[name], `${path}.${name}`);
  }
  for (const name of PARAMETERS.slice(REQUIRED)) {
    if (checked[name] !== undefined) {
      string(checked[name], `${path}.${name}`);
    }
  }
  if (checked["id"] === "") {
    throw refused("bad-form", `${path}.id is empty`);
  }
  if (!METHOD_FORM.test(checked["method"] as string)) {
    throw refused("bad-form", `${path}.method is not lowercase ASCII letters: ${shown(checked["method"])}`);
  }
  if (!INTENT_FORM.test(checked["intent"] as string)) {
    throw refused("bad-form", `${path}.intent is not ASCII letters, digits and hyphens: ${shown(checked["intent"])}`);
  }
  object(decodeCanonical(checked["request"], `${path}.request`), `${path}.request`);
  if (checked["opaque"] !== undefined) {
    stringMap(decodeCanonical(checked["opaque"], `${path}.opaque`), `${path}.opaque`);
  }
  if (checked["expires"] !== undefined) {
    dateTime(checked["expires"], `${path}.expires`);
  }
  if (checked["header"] !== undefined && checked["header"] !== HEADERS.alternateCredential) {
    throw refused("bad-form", `${path}.header is not ${HEADERS.alternateCredential}: ${shown(checked["header"])}`);
  }
  return checked as unknown as Challenge;
}

function credential(value: unknown): Credential {
  const checked = object(value, "Credential");
  challenge(checked["challenge"], "Credential.challenge");
  object(checked["payload"], "Credential.payload");
  if (checked["source"] !== undefined) {
    string(checked["source"], "Credential.source");
  }
  return checked as unknown as Credential;
}

function fromOpaque(opaque: string | undefined, path: string): ReadLegalContext {
  if (opaque === undefined) {
    throw refused("wrong-type", `${path}.opaque is absent`);
  }
  const map = stringMap(decodeCanonical(opaque, `${path}.opaque`), `${path}.opaque`);
  const hash = readHashHex(string(map[PLACES.opaque.hash], `${path}.opaque.${PLACES.opaque.hash}`));
  const legalContextUrl = string(map[PLACES.opaque.legalContextUrl], `${path}.opaque.${PLACES.opaque.legalContextUrl}`);
  return { hash, legalContextUrl };
}

/** The `request` parameter: base64url, without padding, of the request's JSON in its JCS (RFC 8785) form. */
export function encodeRequest(request: Record<string, unknown>): string {
  return encodeCanonical(object(request, "the request"));
}

/** The request from a `request` parameter. JSON not in its JCS form, and base64url not in its one form, are refused. */
export function decodeRequest(value: string): Record<string, unknown> {
  return object(decodeCanonical(value, "the request"), "the request");
}

/** The `opaque` parameter: base64url, without padding, of a map of strings as JSON in its JCS (RFC 8785) form. */
export function encodeOpaque(opaque: Record<string, string>): string {
  return encodeCanonical(stringMap(opaque, "the opaque map"));
}

/**
 * The map of strings from an `opaque` parameter. JSON not in its JCS form, and base64url not in its one form, are
 * refused.
 */
export function decodeOpaque(value: string): Record<string, string> {
  return stringMap(decodeCanonical(value, "the opaque map"), "the opaque map");
}

/**
 * A copy of the challenge with H and the link to the ATR placed in its `opaque` map, which is created where the
 * challenge has none. A map that already holds either member is refused. The challenge's `id` binds `opaque`, so it is
 * bound after this placing.
 */
export function placeLegalContext(message: Challenge, h: Uint8Array, legalContextUrl: string): Challenge {
  const checked = challenge(message, "Challenge");
  string(legalContextUrl, "legalContextUrl");
  const map = checked.opaque === undefined ? {} : decodeOpaque(checked.opaque);
  for (const name of Object.values(PLACES.opaque)) {
    if (name in map) {
      throw refused("already-placed", `Challenge.opaque already holds ${name}`);
    }
  }
  const opaque = encodeOpaque({
    ...map,
    [PLACES.opaque.hash]: writeHashHex(h),
    [PLACES.opaque.legalContextUrl]: legalContextUrl,
  });
  return { ...checked, opaque };
}

/** H and the link to the ATR from a challenge's `opaque` map. */
export function readChallenge(message: Challenge): ReadLegalContext {
  return fromOpaque(challenge(message, "Challenge").opaque, "Challenge");
}

/** H and the link to the ATR from the `opaque` map a credential echoes. */
export function readCredential(message: Credential): ReadLegalContext {
  return fromOpaque(credential(message).challenge.opaque, "Credential.challenge");
}

/** A character a quoted-string holds: a tab, a space or a visible ASCII character. */
const QUOTABLE = /^[\t\x20-\x7e]*$/;

/**
 * The WWW-Authenticate field value of one Payment challenge: the scheme, then each parameter present as a
 * quoted-string, in the order id, realm, method, intent, request, description, opaque, digest, expires, header. A
 * member that is not a parameter, and a value with a character a quoted-string cannot hold, are refused.
 */
export function encodeChallengeHeader(message: Challenge): string {
  const checked = challenge(message, "Challenge") as unknown as JsonObject;
  for (const name of Object.keys(checked)) {
    if (!(PARAMETERS as readonly string[]).includes(name)) {
      throw refused("bad-form", `Challenge.${name} is not a parameter of a Payment challenge`);
    }
  }
  const written = [];
  for (const name of PARAMETERS) {
    const value = checked[name];
    if (value === undefined) {
      continue;
    }
    if (!QUOTABLE.test(value as string)) {
      throw refused("bad-form", `Challenge.${name} holds a character a quoted-string cannot hold`);
    }
    written.push(`${name}="${(value as string).replace(/[\\"]/g, (c) => `\\${c}`)}"`);
  }
  return `${SCHEME} ${written.join(", ")}`;
}

/**
 * One Payment challenge from a WWW-Authenticate field value, read by RFC 9110's auth-param grammar. The scheme and the
 * parameter names are matched without regard to case. Parameters that are not the Payment protocol's are ignored. A
 * parameter named twice, a field value holding anything after the challenge's parameters, and a character outside
 * visible ASCII, a space and a tab are refused.
 */
export function decodeChallengeHeader(value: string): Challenge {
  const text = string(value, "the challenge header");
  let at = 0;
  const fault = (what: string) =>
    refused("bad-form", `the challenge header is not one Payment challenge: ${what} at ${at}`);
  const token = (): string => {
    const start = at;
    while (at < text.length && TOKEN_FORM.test(text[at] as string)) {
      at++;
    }
    if (at === start) {
      throw fault("a token expected");
    }
    return text.slice(start, at);
  };
  const space = (): void => {
    while (text[at] === " " || text[at] === "\t") {
      at++;
    }
  };
  const quoted = (): string => {
    let out = "";
    at++;
    for (;;) {
      const c = text[at];
      if (c === undefined) {
        throw fault("a quoted-string that does not end");
      }
      if (c === '"') {
        at++;
        return out;
      }
      if (c === "\\") {
        at++;
        const escaped = text[at];
        if (escaped === undefined || !QUOTABLE.test(escaped)) {
          throw fault("a backslash before no character a quoted-string can hold");
        }
        out += escaped;
      } else if (QUOTABLE.test(c)) {
        out += c;
      } else {
        throw fault("a character a quoted-string cannot hold");
      }
      at++;
    }
  };
  if (token().toLowerCase() !== SCHEME.toLowerCase()) {
    throw refused("bad-form", "the challenge header's scheme is not Payment");
  }
  if (text[at] !== " ") {
    throw fault("a space after the scheme expected");
  }
  space();
  const parameters = new Map<string, string>();
  for (;;) {
    const name = token().toLowerCase();
    space();
    if (text[at] !== "=") {
      throw fault("= expected");
    }
    at++;
    space();
    const parameter = text[at] === '"' ? quoted() : token();
    if (parameters.has(name)) {
      throw refused("duplicate-member", `the challenge header names ${name} twice`);
    }
    parameters.set(name, parameter);
    space();
    if (at === text.length) {
      break;
    }
    if (text[at] !== ",") {
      throw fault(", expected");
    }
    at++;
    space();
  }
  const read: JsonObject = {};
  for (const name of PARAMETERS) {
    const parameter = parameters.get(name);
    if (parameter !== undefined) {
      read[name] = parameter;
    }
  }
  return challenge(read, "Challenge");
}

/**
 * The credential's field value: the scheme, a space, and base64url, without padding, of the credential's JSON in its
 * JCS (RFC 8785) form.
 */
export function encodeCredentialHeader(message: Credential): string {
  return `${SCHEME} ${encodeCanonical(credential(message))}`;
}

/**
 * A credential from its field value. The scheme is matched without regard to case. Its JSON is read as LCP-Core's
 * readJson reads it, so these are refused: a byte-order mark at its start, a member named twice, and a number that is
 * another number once it is held as a double and written again in its shortest form.
 */
export function decodeCredentialHeader(value: string): Credential {
  const text = string(value, "the credential header");
  const space = text.indexOf(" ");
  if (space === -1 || text.slice(0, space).toLowerCase() !== SCHEME.toLowerCase()) {
    throw refused("bad-form", "the credential header is not the Payment scheme followed by a space");
  }
  const encoded = text.slice(space).replace(/^ +/, "");
  if (!BASE64URL_FORM.test(encoded)) {
    throw refused("bad-form", "the credential header's value is not base64url without padding");
  }
  return credential(readJson(jsonText(decodeBase64Url(encoded), "the credential")));
}
