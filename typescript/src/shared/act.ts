import { string } from "./members.js";
import { refused, shown } from "./refusal.js";

/** What a signed act says, alike on every rail. `Act` is that rail's own `SignedAct`. */
export interface ReadSignedAct<Act = unknown> {
  /** H, the hash of the ATR that the act agrees to. */
  hash: Uint8Array;
  /** The account that the act names as its signer. */
  signer: string;
  /** The account the act pays. */
  named: string;
  /**
   * Whether the bytes alone show that the signer's own key signed. Where they do not, the ledger alone can say who may
   * sign for that account, and nothing is claimed here.
   */
  proved: boolean;
  /** All that the act says, as `decodeSignedAct` gives it: its terms among it. */
  act: Act;
}

/**
 * An act not yet signed. `act` is what `encodeSignedAct` takes, and `toSign` is what a key or a wallet of the rail is
 * given to sign.
 */
export interface BuiltAct<Act, ToSign = Uint8Array<ArrayBuffer>> {
  act: Act;
  toSign: ToSign;
}

/**
 * The bytes an act is read from, as a copy: whoever gave them may write over their own while a signature is checked.
 * `longest` is there on a rail whose own library takes far longer to read many bytes than few.
 */
export function actBytes(value: unknown, longest = Infinity): Uint8Array<ArrayBuffer> {
  if (!(value instanceof Uint8Array)) {
    throw refused("wrong-type", "an act is read from bytes");
  }
  if (value.length > longest) {
    throw refused(
      "not-this-act",
      `these are ${value.length} bytes, and an act of this rail has ${longest} at the most`,
    );
  }
  return new Uint8Array(value);
}

/** Refuses a network that is none of the rail's. */
export function ownNetwork(network: unknown, isNetwork: (name: string) => boolean): void {
  if (!isNetwork(string(network, "the network"))) {
    throw refused("wrong-network", `${shown(network)} is not a network of this rail`);
  }
}
