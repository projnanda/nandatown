"""Request headers whose values come from the environment: sent, never recorded.

A hosted agent usually wants an API key in a request header, such as
``X-API-Key`` or ``Authorization: Bearer ...``, which credentials in a URL
cannot carry (#370). ``test-agent --header-from-env NAME=VAR`` sends header
NAME, with the value of environment variable VAR, on every request Town
makes to the endpoint under test: the card fetch and each message.

What Town records is the header's name, the variable's name and a label of
the value, ``<header 1a2b3c4d>``: a digest keyed by the same secret in the
Town home that labels URL credentials, so two keys can be told apart and
neither can be recovered. In text that comes from the operator or the agent,
every occurrence of the value is replaced by that label, and so is the token
of an authorization scheme ("Bearer <token>") on its own. Town's own text and
the protocol's expected words are left alone, so a short value cannot change
what a run is judged on. The rerun command names the variable, not the value,
and has a placeholder for any other argument that holds the value.

A value is refused, before anything is sent, unless it is a plain header
value: printable ASCII, with no leading or trailing whitespace. httpx sends
a line break inside a value as written, which would let a value add a
header of its own. Headers that Town sets for itself, for framing, encoding
and routing, cannot be replaced: the request would no longer be the one the
profile describes.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from typing import Iterable, Mapping

# Matched with fullmatch: "$" would also match before a final line break.
# RFC 9110 token: the characters a field name may use.
_TOKEN = re.compile(r"[!#$%&'*+.^_`|~0-9A-Za-z-]+")
_ENV_NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
# Visible ASCII, with space and tab allowed between visible characters.
_PLAIN_VALUE = re.compile(r"[\x21-\x7e](?:[\x20-\x7e\t]*[\x21-\x7e])?")

TOWN_SET = frozenset({
    "host", "content-length", "content-type", "content-encoding",
    "accept-encoding", "transfer-encoding", "connection", "te", "upgrade",
    "trailer", "keep-alive", "expect", "proxy-authorization",
    "proxy-connection",
})

SPEC_HELP = (
    "NAME=ENV_VAR: send header NAME with the value of environment variable"
    " ENV_VAR on every request to the endpoint under test. The value is"
    " replaced by a label in what is printed and recorded; repeat for"
    " several headers.")


class HeaderSpecError(ValueError):
    """A --header-from-env spec Town cannot use. Never quotes the value."""


@dataclass(frozen=True)
class EnvHeader:
    """One header to send: its name, its variable, and the value read."""

    name: str
    env: str
    value: str = field(repr=False)

    def spec(self) -> str:
        """The spec as given: what a rerun command repeats."""
        return f"{self.name}={self.env}"

    def __str__(self) -> str:
        return f"{self.name} from ${self.env}"


def _value_problem(value: str) -> str | None:
    if not value:
        return "is empty"
    if value != value.strip(" \t"):
        return "has leading or trailing whitespace"
    if not _PLAIN_VALUE.fullmatch(value):
        return ("holds a character a header value cannot carry (a line"
                " break, a control character or non-ASCII text)")
    return None


def headers_from_env(specs: Iterable[str],
                     environ: Mapping[str, str] | None = None
                     ) -> list[EnvHeader]:
    """The headers specs name, read from environ, in the order given.

    Raises HeaderSpecError naming the spec or variable at fault, and never
    the value.
    """
    env = os.environ if environ is None else environ
    headers: list[EnvHeader] = []
    seen: set[str] = set()
    for spec in specs:
        name, sep, var = spec.partition("=")
        if not sep:
            raise HeaderSpecError(
                f"--header-from-env {spec!r}: expected NAME=ENV_VAR")
        if not _TOKEN.fullmatch(name):
            raise HeaderSpecError(
                f"--header-from-env {spec!r}: {name!r} is not a header name")
        if name.lower() in TOWN_SET:
            raise HeaderSpecError(
                f"--header-from-env: Town sets {name} itself; it cannot be"
                " replaced")
        if name.lower() in seen:
            raise HeaderSpecError(
                f"--header-from-env: {name} is given more than once")
        if not _ENV_NAME.fullmatch(var):
            raise HeaderSpecError(
                f"--header-from-env {spec!r}: {var!r} is not an environment"
                " variable name")
        if var not in env:
            raise HeaderSpecError(
                f"--header-from-env: {var} is not set; set it to the value"
                f" of the {name} header")
        problem = _value_problem(env[var])
        if problem:
            raise HeaderSpecError(
                f"--header-from-env: the value of {var} {problem}; it is not"
                " sent or shown")
        seen.add(name.lower())
        headers.append(EnvHeader(name, var, env[var]))
    return headers


def as_request_headers(headers: Iterable[EnvHeader]) -> dict[str, str]:
    return {header.name: header.value for header in headers}
