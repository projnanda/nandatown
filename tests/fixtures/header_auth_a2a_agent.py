"""The reference A2A agent behind an API key header.

A test fixture for header credentials, not an independent agent. It answers
only when the request carries the header argv[2] with the value argv[3], as
a hosted agent platform does, and everything else gets 401.
"""
import sys

import uvicorn

from nandatown.a2a_adapter import build_a2a_app

port, header, value = int(sys.argv[1]), sys.argv[2], sys.argv[3]
inner = build_a2a_app(f"http://127.0.0.1:{port}")
expected_name, expected_value = header.lower().encode(), value.encode()


async def app(scope, receive, send):
    if scope["type"] == "http" and dict(scope.get("headers") or []).get(
            expected_name) != expected_value:
        await send({"type": "http.response.start", "status": 401,
                    "headers": [(b"content-type", b"text/plain")]})
        await send({"type": "http.response.body", "body": b"unauthorized"})
        return
    await inner(scope, receive, send)


uvicorn.run(app, host="127.0.0.1", port=port, log_level="error")
