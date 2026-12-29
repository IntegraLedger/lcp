// By itself, so that a pairing with another ledger, which takes ./charge.js, loads nothing of Ethereum's.
import { chainIn } from "../../shared/ethereum.js";
import { string, uint } from "../../shared/members.js";
import { refused, shown } from "../../shared/refusal.js";

/** The network's number as MPP's methods write it, which is a number of JSON: so one that JSON holds exactly. */
export function chainNumber(network: unknown): number {
  const chain = chainIn(string(network, "the network"));
  if (chain === undefined) {
    throw refused("not-this-pairing", `${shown(network)} is not a network of this pairing`);
  }
  return Number(uint(chain, 53, "the network's number"));
}
