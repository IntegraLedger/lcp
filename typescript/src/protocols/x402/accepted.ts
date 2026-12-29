import { object, string } from "../../shared/members.js";
import { refused, shown } from "../../shared/refusal.js";

/**
 * The network that a buyer's accepted requirements name, where they are of this scheme and of one of a rail's networks.
 * `methods` are the scheme's ways of transfer that the pairing takes, where the scheme has several. One need not be
 * named.
 */
export function networkAccepted(
  accepted: unknown,
  scheme: string,
  isNetwork: (name: string) => boolean,
  methods?: readonly string[],
): string {
  const members = object(accepted, "accepted");
  if (members["scheme"] !== scheme) {
    throw refused("not-this-pairing", `accepted.scheme is ${shown(members["scheme"])}, not ${scheme}`);
  }
  const network = string(members["network"], "accepted.network");
  if (!isNetwork(network)) {
    throw refused("not-this-pairing", `accepted.network is not a network of this pairing: ${network}`);
  }
  const { assetTransferMethod: method } =
    members["extra"] === undefined ? {} : object(members["extra"], "accepted.extra");
  if (methods !== undefined && method !== undefined && !methods.some((each) => each === method)) {
    throw refused(
      "not-this-pairing",
      `accepted.extra.assetTransferMethod is ${shown(method)}, not ${methods.join(" or ")}`,
    );
  }
  return network;
}
