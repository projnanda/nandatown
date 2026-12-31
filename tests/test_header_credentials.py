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
from nandatown.a2a_transport import read_json
from nandatown.bundle import load_bundle, verify_bundle
from nandatown.cli import main
from nandatown.header_credentials import (
    EnvHeader,
    HeaderSpecError,
    headers_from_env,
)
from nandatown.path_profiles import PATH_PROFILES, get_path_profile
from nandatown.path_runner import evaluate_path, run_path_test
from nandatown.records import fingerprint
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


def test_towns_encoding_choice_replaces_a_conflicting_one_in_any_case():
    sent = []

    def handle(request):
        sent.append(request.headers.get_list("accept-encoding"))
        return httpx.Response(200, json={})

    with httpx.Client(base_url="http://agent.test",
                      transport=httpx.MockTransport(handle)) as http:
        for name in ("accept-encoding", "Accept-Encoding", "ACCEPT-ENCODING"):
            read_json(http, "GET", "/", max_response_bytes=1000,
                      timeout_seconds=5, headers={name: "gzip"})

    assert sent == [["identity"]] * 3


# ---- a value that is also a word Town or the protocol uses --------------------

def _run(tmp_path, value, handle, profile=None, url="http://agent.test",
         **options):
    with httpx.Client(base_url="http://agent.test",
                      transport=httpx.MockTransport(handle)) as http:
        return run_path_test(url, str(tmp_path / "runs"), http=http,
                             profile_ref=profile,
                             request_headers=[EnvHeader(HEADER, VAR, value)],
                             **options)


def _good_agent(request):
    """Answers every profile correctly, refusing a changed retry."""
    if request.method == "GET":
        return httpx.Response(200, json=build_agent_card("http://agent.test"))
    envelope = json.loads(request.content)
    order = json.loads(envelope["params"]["message"]["parts"][0]["text"])
    result = {"id": "t1", "kind": "task", "status": {"state": "completed"},
              "artifacts": [{"artifactId": "a", "parts": [{
                  "kind": "text", "text": json.dumps(dict(
                      order, total_cents=3990))}]}]}
    if order.get("quantity") == 5:
        result = {"id": "t2", "kind": "task", "status": {"state": "rejected"}}
    return httpx.Response(200, json={
        "jsonrpc": "2.0", "id": envelope["id"], "result": result})


def _judgment(result):
    return result.verdict, [(s.name, s.status) for s in result.stages]


@pytest.mark.parametrize("profile", sorted(PATH_PROFILES))
@pytest.mark.parametrize("value", [
    "t", "a", "1", "-", "task", "completed", "rejected", "order", "digest",
    "sha256", "request_id", "attempt", "blue"])
def test_a_short_value_does_not_change_the_verdict_or_its_replay(
        tmp_path, profile, value):
    """What the evaluator compares is Town's or the protocol's own text, so
    a header value that happens to occur in it must not rewrite it."""
    plain = _run(tmp_path, KEY, _good_agent, profile)[1]
    assert plain.verdict == "passed", plain

    bundle, result = _run(tmp_path, value, _good_agent, profile)

    assert _judgment(result) == _judgment(plain)
    assert verify_bundle(bundle) == []
    recorded = load_bundle(bundle)
    replayed = evaluate_path(get_path_profile(profile),
                             recorded["run"].run_id, recorded["events"])
    assert _judgment(replayed) == _judgment(plain)
    card = next(e for e in recorded["events"] if e.kind == "card_retrieved")
    assert card.detail["digest"] == fingerprint(
        build_agent_card("http://agent.test"))


def test_a_short_value_keeps_a_matching_pin_a_match(tmp_path):
    pin = fingerprint(build_agent_card("http://agent.test"))

    bundle, result = _run(tmp_path, "a", _good_agent, pin_card_digest=pin)

    assert dict(_judgment(result)[1])["descriptor_consistency"] == "passed"
    assert verify_bundle(bundle) == []
    config = load_bundle(bundle)["run"].config
    assert config["pinned_card_digest"] == pin
    assert f"--pin-card-digest {pin}" in config["rerun_command"]


def test_towns_own_failure_code_is_recorded_as_it_is(tmp_path):
    bundle, _ = _run(tmp_path, "401", lambda _request: httpx.Response(401))

    (failed,) = [e for e in load_bundle(bundle)["events"]
                 if e.kind == "card_fetch_failed"]
    assert failed.detail == {"reason": "a2a_http_status_401"}


@pytest.mark.parametrize("profile", sorted(PATH_PROFILES))
@pytest.mark.parametrize("where", [
    "card_name", "card_version", "task_id", "kind", "state", "request_id",
    "total_cents", "sku", "unparseable"])
def test_a_key_an_agent_puts_in_any_field_is_withheld(tmp_path, where,
                                                      profile):
    """Keeping Town's own text intact must not open a way for the agent to
    get the key into a bundle, in a field's value or in a nested name."""
    for planted in (KEY, f"x {KEY} y", {KEY: [KEY]}):
        def handle(request, planted=planted):
            response = json.loads(_good_agent(request).content)
            if request.method == "GET":
                if where.startswith("card_"):
                    response[where.removeprefix("card_")] = planted
                return httpx.Response(200, json=response)
            result = response["result"]
            if where == "task_id":
                result["id"] = planted
            elif where == "kind":
                result["kind"] = planted
            elif where == "state":
                result["status"]["state"] = planted
            elif "artifacts" in result:
                part = result["artifacts"][0]["parts"][0]
                if where == "unparseable":
                    part["text"] = f"{'z' * 190}{planted}"
                else:
                    part["text"] = json.dumps(dict(
                        json.loads(part["text"]), **{where: planted}))
            return httpx.Response(200, json=response)

        bundle, result = _run(tmp_path, KEY, handle, profile)

        assert files_containing(bundle, KEY) == []
        assert files_containing(bundle, KEY[:10]) == []
        assert verify_bundle(bundle) == []


# ---- a value that is also in what the operator typed --------------------------

SPACED = "Bearer a/b+c=d&e"


@pytest.mark.parametrize("value, in_url", [
    (KEY, KEY), (SPACED, "Bearer%20a%2Fb%2Bc%3Dd%26e")])
def test_a_key_that_is_also_in_the_url_is_not_in_the_rerun(tmp_path, value,
                                                           in_url):
    bundle, _ = _run(tmp_path, value, _good_agent,
                     url=f"http://agent.test/?k={in_url}")

    assert files_containing(bundle, in_url) == []
    config = load_bundle(bundle)["run"].config
    assert "--url '<operator-supplied-url>'" in config["rerun_command"]
    assert "http://agent.test/?k=<header " in \
        config["rerun_required_inputs"]["url"]
    assert f"--header-from-env {HEADER}={VAR}" in config["rerun_command"]
    assert verify_bundle(bundle) == []


def test_url_credentials_and_a_key_in_one_url_are_both_withheld(tmp_path):
    bundle, _ = _run(tmp_path, KEY, _good_agent,
                     url=f"http://me:hunter22@agent.test/?k={KEY}")

    assert files_containing(bundle, KEY) == []
    assert files_containing(bundle, "hunter22") == []
    required = load_bundle(bundle)["run"].config["rerun_required_inputs"]["url"]
    assert "<credentials " in required and "<header " in required


def test_a_key_in_any_other_rerun_argument_is_a_placeholder(tmp_path):
    index = tmp_path / f"{KEY}.json"
    index.write_text(json.dumps({"agents": {f"seller-{KEY}": {
        "url": "http://agent.test"}}}))

    bundle, _ = _run(tmp_path, KEY, _good_agent, url=None,
                     index_file=str(index), agent_name=f"seller-{KEY}",
                     pin_card_digest=KEY)

    assert files_containing(bundle, KEY) == []
    config = load_bundle(bundle)["run"].config
    for name in ("index", "agent-name", "pin-card-digest"):
        assert f"--{name} '<operator-supplied-{name}>'" in \
            config["rerun_command"]
        assert "<header " in config["rerun_required_inputs"][name]


@pytest.mark.parametrize("by_index", [False, True])
def test_a_key_in_the_locator_is_not_printed(tmp_path, capsys, monkeypatch,
                                             by_index):
    monkeypatch.setenv(VAR, KEY)
    index = tmp_path / "index.json"
    index.write_text(json.dumps({"agents": {f"seller-{KEY}": {
        "url": f"http://127.0.0.1:9/?k={KEY}"}}}))
    locator = (["--index", str(index), "--agent-name", f"seller-{KEY}"]
               if by_index else ["--url", f"http://127.0.0.1:9/?k={KEY}"])

    _, out, bundle = bundle_of(capsys, [
        "test-agent", *locator, "--header-from-env", f"{HEADER}={VAR}",
        "--out", str(tmp_path / "runs")])

    assert KEY not in out
    assert "path test of" in out and "<header " in out.split("\n")[0]
    assert files_containing(bundle, KEY) == []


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
