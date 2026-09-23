#!/usr/bin/env python3
"""Query the booted simulator's accessibility tree by label.

AXe can *tap* by AXLabel, but xcui's wait/assert work on AXUniqueId, which this
app leaves null everywhere — it sets accessibilityLabel and no testID. Rather
than add test-only identifiers to shipping components, this reads the tree AXe
already exposes and matches on the labels the app genuinely declares.

  a11y.py wait  <label> [--timeout 15] [--udid X]   exit 0 once it appears
  a11y.py count <label> [--udid X]                  print how many match
  a11y.py gone  <label> [--timeout 15] [--udid X]   exit 0 once it disappears
  a11y.py value <label> [--udid X]                  print its AXValue
  a11y.py deny-label [--udid X]                     print the alert's deny button label
"""
import argparse
import json
import re
import subprocess
import sys
import time


class AxeError(RuntimeError):
    """AXe itself failed — distinct from the screen not holding an element."""


def tree(udid, _retry=True):
    """Read the accessibility tree.

    Every failure mode here used to return [], which callers could only read as
    "the element is not on screen". A broken simulator connection then surfaced
    as a confusing 15-second wait for a label that was never going to appear.
    AXe does hiccup transiently during app transitions, so one retry first, then
    raise with whatever it actually said.
    """
    cmd = ["axe", "describe-ui"]
    if udid:
        cmd += ["--udid", udid]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    except subprocess.TimeoutExpired:
        if _retry:
            return tree(udid, _retry=False)
        raise AxeError("axe describe-ui did not return within 30s") from None

    if out.returncode != 0:
        if _retry:
            return tree(udid, _retry=False)
        raise AxeError(f"axe describe-ui exited {out.returncode}: {out.stderr.strip()[:200]}")

    try:
        return json.loads(out.stdout)
    except json.JSONDecodeError:
        if _retry:
            return tree(udid, _retry=False)
        raise AxeError("axe describe-ui returned output that is not JSON") from None


def walk(nodes):
    """AXe returns a forest; children nest under 'children'."""
    stack = list(nodes) if isinstance(nodes, list) else [nodes]
    while stack:
        node = stack.pop()
        if not isinstance(node, dict):
            continue
        yield node
        kids = node.get("children")
        if isinstance(kids, list):
            stack.extend(kids)


def matches(udid, label):
    # Substring, not equality: several labels here are built from templates
    # (e.g. "View details for <name>"), and headline Text spans nest so their
    # AXLabel can carry surrounding copy.
    return [n for n in walk(tree(udid))
            if label in (n.get("AXLabel") or "")]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["wait", "count", "gone", "value", "deny-label"])
    ap.add_argument("label", nargs="?", default="")
    ap.add_argument("--timeout", type=float, default=15.0)
    ap.add_argument("--udid", default=None)
    a = ap.parse_args()

    if a.mode == "deny-label":
        # The system permission alert's decline button. Localised, and spelled
        # with a typographic apostrophe in English, so it is read rather than
        # assumed. Prefer the negative option; fall back to nothing rather than
        # guessing, since tapping the wrong one grants a permission.
        buttons = [n for n in walk(tree(a.udid))
                   if n.get("role") == "AXButton" and (n.get("AXLabel") or "")]
        for b in buttons:
            label = b["AXLabel"]
            if re.match(r"^Don.?t Allow$", label):
                print(label)
                return 0
        return 1

    if a.mode == "count":
        print(len(matches(a.udid, a.label)))
        return 0

    if a.mode == "value":
        found = matches(a.udid, a.label)
        if not found:
            print(f"no element labelled {a.label!r}", file=sys.stderr)
            return 1
        print(found[0].get("AXValue") or "")
        return 0

    want_present = a.mode == "wait"
    deadline = time.time() + a.timeout
    while time.time() < deadline:
        if (len(matches(a.udid, a.label)) > 0) == want_present:
            return 0
        time.sleep(0.4)

    verb = "appear" if want_present else "disappear"
    print(f"timed out after {a.timeout}s waiting for {a.label!r} to {verb}",
          file=sys.stderr)
    return 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except AxeError as exc:
        # Exit 2, not 1: callers can tell "the harness broke" from "the element
        # is not there", which are very different things to go and investigate.
        print(f"axe failure: {exc}", file=sys.stderr)
        sys.exit(2)
