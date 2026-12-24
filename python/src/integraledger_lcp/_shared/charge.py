"""What the pairings with MPP's `charge` share."""

from typing import Any

from integraledger_lcp._shared.ethereum import chain_of
from integraledger_lcp._shared.members import array, record, uint
from integraledger_lcp._shared.refusal import refused


def details_of(request: object) -> dict[str, Any]:
    """What the request of a charge says by its method. One that splits its amount between several accounts is refused:
    an act pays one, and whoever read only the first would pay another charge than was asked for."""
    details = record(record(request, "the request").get("methodDetails"), "request.methodDetails")
    if "splits" in details and array(details["splits"], "request.methodDetails.splits"):
        raise refused("not-this-pairing", "request.methodDetails.splits names other accounts to be paid")
    return details


def chain_number(network: object) -> int:
    """The network's number as MPP's methods write it, which is a number of JSON: so one that JSON holds exactly."""
    return uint(chain_of(network, "not-this-pairing"), 53, "the network's number")


def network_in(details: dict[str, Any]) -> str:
    """The CAIP-2 name of the network whose number the request gives."""
    network = f"eip155:{uint(details.get('chainId'), 53, 'request.methodDetails.chainId')}"
    chain_of(network, "not-this-pairing")
    return network
