"""Request headers read from the environment: sent, never recorded (#370).

A hosted agent platform usually wants an API key in a request header, which
URL credentials cannot carry. ``test-agent --header-from-env NAME=VAR`` sends
header NAME with the value of environment variable VAR. What Town records is
the header's name, the variable's name and a keyed label of the value.
"""
from __future__ import annotations

import contextlib
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
import pytest

from nandatown.a2a_adapter import build_agent_card
from nandatown.bundle import load_bundle, verify_bundle
from nandatown.cli import main
from nandatown.header_credentials import (
    EnvHeader,
    HeaderSpecError,
    headers_from_env,
)
from nandatown.path_runner import run_path_test
from nandatown.receipt import verify_receipt
from nandatown.url_credentials import Labeller, Scrubber

HEADER, VAR, KEY = "X-API-Key", "TOWN_TEST_AGENT_KEY", "sk-live-7f3a9c2e41d8b6"
FIXTURES = Path(__file__).parent / "fixtures"
LABEL = Labeller(b"k" * 32)


@pytest.fixture(autouse=True)
def town_home(tmp_path, monkeypatch):
    home = tmp_path / "home"
    monkeypatch.setenv("NANDATOWN_HOME", str(home))
    return home


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@contextlib.contextmanager
def running_key_agent(header=HEADER, value=KEY):
    """A real localhost A2A agent that answers only header: value."""
    port = free_port()
    root = Path(__file__).resolve().parents[1]
    process = subprocess.Popen(
        [sys.executable, str(FIXTURES / "header_auth_a2a_agent.py"),
         str(port), header, value],
        env=dict(os.environ, PYTHONPATH=str(root / "src")),
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    base = f"127.0.0.1:{port}"
    for _ in range(100):
        try:
            httpx.get(f"http://{base}/", trust_env=False, timeout=1)
            break
        except httpx.HTTPError:
            time.sleep(0.05)
    try:
        yield base
    finally:
        process.terminate()
        process.wait(timeout=10)


@pytest.fixture
def key_agent():
    with running_key_agent() as base:
        yield base


def files_containing(directory, needle):
    return sorted(str(p.relative_to(directory)) for p in Path(directory).rglob("*")
                  if p.is_file() and needle.encode() in p.read_bytes())


def bundle_of(capsys, argv):
    code = main(argv)
    out = capsys.readouterr().out
    return code, out, out.rsplit("Evidence bundle: ", 1)[1].split()[0]


# ---- reading a header from the environment ----------------------------------

def test_a_spec_names_a_header_and_the_variable_holding_its_value():
    (header,) = headers_from_env([f"{HEADER}={VAR}"], {VAR: KEY})

    assert (header.name, header.env, header.value) == (HEADER, VAR, KEY)
    assert header.spec() == f"{HEADER}={VAR}"
    # Repeated in a traceback or a log, a header never shows its value.
    assert KEY not in repr(header) and KEY not in str(header)


def test_several_headers_are_read_in_the_order_given():
    headers = headers_from_env(
        ["Authorization=TOKEN", "X-Tenant=TENANT"],
        {"TOKEN": "Bearer abc123def456", "TENANT": "acme-prod"})

    assert [(h.name, h.value) for h in headers] == [
        ("Authorization", "Bearer abc123def456"), ("X-Tenant", "acme-prod")]


@pytest.mark.parametrize("spec, environ, problem", [
    ("X-API-Key", {}, "NAME=ENV_VAR"),
    ("=VAR", {"VAR": KEY}, "header name"),
    ("X API Key=VAR", {"VAR": KEY}, "header name"),
    ("X-API-Key:=VAR", {"VAR": KEY}, "header name"),
    ("X-API-Key\n=VAR", {"VAR": KEY}, "header name"),
    ("X-API-Key=VAR\n", {"VAR\n": KEY}, "environment variable name"),
    ("X-API-Key=", {}, "environment variable name"),
    ("X-API-Key=1VAR", {"1VAR": KEY}, "environment variable name"),
    ("X-API-Key=VAR", {}, "VAR is not set"),
    ("X-API-Key=VAR", {"VAR": ""}, "VAR is empty"),
])
def test_an_unusable_spec_is_refused_before_anything_is_sent(spec, environ,
                                                              problem):
    with pytest.raises(HeaderSpecError, match=problem):
        headers_from_env([spec], environ)


@pytest.mark.parametrize("name", [
    "Host", "content-length", "Content-Type", "Accept-Encoding",
    "Transfer-Encoding", "Connection", "TE", "Upgrade", "Trailer",
    "Keep-Alive", "Expect", "Proxy-Authorization", "Proxy-Connection",
])
def test_a_header_town_controls_cannot_be_replaced(name):
    """Town owns framing and encoding; replacing them would test a
    different request than the one the profile describes."""
    with pytest.raises(HeaderSpecError, match="Town sets"):
        headers_from_env([f"{name}=VAR"], {"VAR": KEY})


def test_the_same_header_twice_is_refused_whatever_its_case():
    with pytest.raises(HeaderSpecError, match="more than once"):
        headers_from_env(["X-API-Key=A", "x-api-key=B"], {"A": KEY, "B": KEY})


@pytest.mark.parametrize("value", [
    f"{KEY}\r\nX-Injected: 1",   # httpx would send this as written
    f"{KEY}\n",
    f"{KEY}\x00",
    f"{KEY}\x7f",
    f"{KEY}é",                   # httpx cannot encode it
    f" {KEY}",
    f"{KEY} ",
])
def test_a_value_that_is_not_a_plain_header_value_is_refused_unshown(value):
    with pytest.raises(HeaderSpecError) as refused:
        headers_from_env([f"{HEADER}={VAR}"], {VAR: value})

    assert KEY not in str(refused.value)
    assert VAR in str(refused.value)


# ---- labelling and withholding a header value -------------------------------

def test_a_header_value_has_one_label_and_two_values_have_two():
    one = LABEL.label_header(HEADER, KEY)
    assert one == LABEL.label_header(HEADER, KEY)
    assert one != LABEL.label_header(HEADER, KEY + "x")
    assert one.startswith("<header ") and KEY not in one


def test_a_key_that_cannot_be_used_withholds_the_header_value():
    assert Labeller(withhold_only=True).label_header(HEADER, KEY) \
        == "<header withheld>"


def test_a_registered_value_is_replaced_wherever_it_appears():
    scrubber = Scrubber(LABEL)
    header = EnvHeader(HEADER, VAR, KEY)
    scrubber.register_header(header)
    label = LABEL.label_header(HEADER, KEY)

    assert scrubber(f"agent said: your key is {KEY}.") \
        == f"agent said: your key is {label}."
    assert scrubber(KEY + KEY) == label + label


def test_the_token_of_an_authorization_scheme_is_withheld_on_its_own():
    """An agent may repeat the token without its "Bearer " scheme."""
    token = "abc123def456ghi789"
    scrubber = Scrubber(LABEL)
    scrubber.register_header(EnvHeader("Authorization", "T", f"Bearer {token}"))

    shown = scrubber(f"Bearer {token} and bare {token}")
    assert token not in shown


# ---- the header on the wire ---------------------------------------------------

def _agent(seen, reply_text=None):
    """A mock A2A agent that keeps every request's headers."""
    def handle(request):
        seen.append((request.method, request.url.path, dict(request.headers)))
        if request.method == "GET":
            return httpx.Response(200, json=build_agent_card("http://agent.test"))
        envelope = json.loads(request.content)
        text = reply_text if reply_text is not None else json.dumps(
            {"request_id": json.loads(envelope["params"]["message"]["parts"][0]
                                      ["text"])["request_id"],
             "total_cents": 3990})
        return httpx.Response(200, json={
            "jsonrpc": "2.0", "id": envelope["id"], "result": {
                "id": "t1", "kind": "task", "status": {"state": "completed"},
                "artifacts": [{"artifactId": "a", "parts": [
                    {"kind": "text", "text": text}]}]}})
    return handle


def test_the_header_goes_with_the_card_fetch_and_every_message(tmp_path):
    seen = []
    url = "http://agent.test"
    with httpx.Client(base_url=url,
                      transport=httpx.MockTransport(_agent(seen))) as http:
        run_path_test(url, str(tmp_path / "runs"), http=http,
                      request_headers=[EnvHeader(HEADER, VAR, KEY)])

    methods = {method for method, _path, _headers in seen}
    assert methods == {"GET", "POST"}, seen
    assert all(headers.get(HEADER.lower()) == KEY for *_, headers in seen)
    # Town's own encoding choice still holds.
    assert all(headers.get("accept-encoding") == "identity"
               for *_, headers in seen)


def test_an_agent_that_repeats_the_key_is_recorded_without_it(tmp_path):
    seen = []
    url = "http://agent.test"
    with httpx.Client(base_url=url, transport=httpx.MockTransport(
            _agent(seen, reply_text=f"not json, but here is {KEY}"))) as http:
        bundle, _ = run_path_test(url, str(tmp_path / "runs"), http=http,
                                  request_headers=[EnvHeader(HEADER, VAR, KEY)])

    assert files_containing(bundle, KEY) == []
    previews = [e.detail.get("text", "") for e in load_bundle(bundle)["events"]
                if e.kind == "fulfillment_unparseable"]
    assert any("<header " in p for p in previews), previews


# ---- end to end, through the CLI, against a real agent -----------------------

def test_the_key_reaches_the_agent_and_nothing_records_it(
        tmp_path, capsys, monkeypatch, key_agent):
    monkeypatch.setenv(VAR, KEY)

    code, out, bundle = bundle_of(capsys, [
        "test-agent", "--url", f"http://{key_agent}",
        "--header-from-env", f"{HEADER}={VAR}",
        "--out", str(tmp_path / "runs")])

    assert code == 0 and "PASSED" in out, out
    assert KEY not in out
    assert files_containing(bundle, KEY) == []
    config = load_bundle(bundle)["run"].config
    (recorded,) = config["request_headers"]
    assert recorded["name"] == HEADER and recorded["from_env"] == VAR
    assert recorded["value"].startswith("<header ")
    # Only the variable's name is recorded, so the rerun is exact.
    assert f"--header-from-env {HEADER}={VAR}" in config["rerun_command"]
    assert recorded["value"] in config["rerun_required_inputs"][f"env:{VAR}"]
    assert verify_bundle(bundle) == []
    assert main(["report", bundle]) == 0
    report = capsys.readouterr().out
    assert f"--header-from-env {HEADER}={VAR}" in report and KEY not in report

    assert main(["receipt", bundle]) == 0
    capsys.readouterr()
    receipt = Path(bundle) / "receipt.json"
    assert KEY not in receipt.read_text()
    assert verify_receipt(str(receipt), bundle) == []


def test_without_the_header_the_same_agent_refuses_town(tmp_path, capsys,
                                                         key_agent):
    code, out, _ = bundle_of(capsys, [
        "test-agent", "--url", f"http://{key_agent}",
        "--out", str(tmp_path / "runs")])

    assert code == 1 and "a2a_http_status_401" in out, out


def test_a_wrong_key_fails_without_being_recorded(tmp_path, capsys,
                                                  monkeypatch, key_agent):
    wrong = "sk-live-not-the-right-one"
    monkeypatch.setenv(VAR, wrong)

    code, out, bundle = bundle_of(capsys, [
        "test-agent", "--url", f"http://{key_agent}",
        "--header-from-env", f"{HEADER}={VAR}",
        "--out", str(tmp_path / "runs")])

    assert code == 1 and "a2a_http_status_401" in out, out
    assert wrong not in out
    assert files_containing(bundle, wrong) == []


def test_an_index_entry_is_reached_with_the_header(tmp_path, capsys,
                                                   monkeypatch, key_agent):
    monkeypatch.setenv(VAR, KEY)
    index = tmp_path / "index.json"
    index.write_text(json.dumps({"agents": {"seller": {
        "url": f"http://{key_agent}"}}}))

    code, out, bundle = bundle_of(capsys, [
        "test-agent", "--index", str(index), "--agent-name", "seller",
        "--header-from-env", f"{HEADER}={VAR}",
        "--out", str(tmp_path / "runs")])

    assert code == 0 and "PASSED" in out, out
    assert files_containing(bundle, KEY) == []
    assert f"--header-from-env {HEADER}={VAR}" in \
        load_bundle(bundle)["run"].config["rerun_command"]


def test_an_unset_variable_stops_the_run_before_it_starts(tmp_path, capsys,
                                                          monkeypatch):
    monkeypatch.delenv(VAR, raising=False)
    out_dir = tmp_path / "runs"

    code = main(["test-agent", "--url", "http://127.0.0.1:9",
                 "--header-from-env", f"{HEADER}={VAR}",
                 "--out", str(out_dir)])

    assert code == 2
    assert f"{VAR} is not set" in capsys.readouterr().out
    assert not out_dir.exists()


def test_the_option_is_for_path_tests_only(tmp_path, capsys, monkeypatch):
    monkeypatch.setenv(VAR, KEY)

    code = main(["test-agent", "--wait", "--header-from-env",
                 f"{HEADER}={VAR}", "--out", str(tmp_path / "runs")])

    assert code == 2
    assert "--url or --index" in capsys.readouterr().out
