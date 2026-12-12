#!/usr/bin/env python3
"""Verify or sync inline BibTeX <pre> blocks in index.html from publications.bib."""

from __future__ import annotations

import argparse
import html
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BIB_ENTRY_RE = re.compile(r"(?m)^(@\w+\{([^,\s]+),[\s\S]*?\n\})")
BIB_BOX_RE = re.compile(
    r'(<div class="bibtex-box" id="([^"]+)"[^>]*>[\s\S]*?<pre>)([\s\S]*?)(</pre>[\s\S]*?</div>)'
)
BIB_KEY_RE = re.compile(r"^@\w+\{([^,\s]+),")


def parse_bib_entries(bib_text: str) -> dict[str, str]:
    """Parse top-level BibTeX entries keyed by citation key."""
    normalized = bib_text.replace("\r\n", "\n")
    entries: dict[str, str] = {}
    for match in BIB_ENTRY_RE.finditer(normalized):
        raw_entry, key = match.group(1).strip(), match.group(2)
        entries[key] = raw_entry
    return entries


def check_or_sync_bibtex(
    index_path: Path,
    bib_path: Path,
    check_only: bool = False,
) -> tuple[bool, int, int, list[str]]:
    """Verify or update inline BibTeX blocks in index.html against publications.bib.

    Returns (in_sync_after, checked_count, updated_count, errors).
    """
    entries = parse_bib_entries(bib_path.read_text(encoding="utf-8"))
    index_text = index_path.read_text(encoding="utf-8").replace("\r\n", "\n")

    matches = list(BIB_BOX_RE.finditer(index_text))
    if not matches:
        return False, 0, 0, ["No <div class=\"bibtex-box\"> blocks found in index.html."]

    errors: list[str] = []
    updated_count = 0
    mismatches = 0

    def replace_box(match: re.Match[str]) -> str:
        nonlocal updated_count, mismatches
        prefix, box_id, pre_inner, suffix = match.groups()
        current = html.unescape(pre_inner).strip().replace("\r\n", "\n")
        key_match = BIB_KEY_RE.match(current)
        if not key_match:
            errors.append(f"Could not extract BibTeX key from block #{box_id}.")
            return match.group(0)

        bib_key = key_match.group(1)
        canonical = entries.get(bib_key)
        if canonical is None:
            errors.append(f"Key '{bib_key}' (block #{box_id}) missing from {bib_path.name}.")
            return match.group(0)

        if current != canonical:
            mismatches += 1
            if check_only:
                errors.append(f"BibTeX mismatch for '{bib_key}' (block #{box_id}).")
                return match.group(0)
            updated_count += 1
            escaped = html.escape(canonical, quote=False)
            return f"{prefix}{escaped}{suffix}"
        return match.group(0)

    new_text = BIB_BOX_RE.sub(replace_box, index_text)
    if errors:
        return False, len(matches), updated_count, errors

    if not check_only and new_text != index_text:
        index_path.write_bytes(new_text.encode("utf-8"))

    return mismatches == 0 or not check_only, len(matches), updated_count, errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify parity without modifying index.html (exit 1 on mismatch).",
    )
    args = parser.parse_args()

    index_path = ROOT / "index.html"
    bib_path = ROOT / "publications.bib"
    ok, checked, updated, errors = check_or_sync_bibtex(
        index_path=index_path,
        bib_path=bib_path,
        check_only=args.check,
    )
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    if args.check:
        print(f"Verified {checked} inline BibTeX blocks match {bib_path.name}.")
    elif updated:
        print(f"Synced {updated} of {checked} inline BibTeX blocks in {index_path.name}.")
    else:
        print(f"All {checked} inline BibTeX blocks in {index_path.name} are already in sync.")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
