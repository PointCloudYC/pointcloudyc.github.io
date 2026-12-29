#!/usr/bin/env python3
"""Read-only verification suite for PointCloudYC/pointcloudyc.github.io."""

from __future__ import annotations

import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Callable

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from build_cv import verify_cv_pdf  # noqa: E402
from sync_bibtex import check_or_sync_bibtex  # noqa: E402

HTML_ATTR_RE = re.compile(r'(?<![\w-])(src|href|data-full)="([^"]*)"')
CSS_URL_RE = re.compile(r'url\(["\']?([^"\')]+)["\']?\)')
CSP_META_RE = re.compile(
    r'<meta\s+http-equiv=["\']Content-Security-Policy["\']\s+content=(?:"([^"]*)"|\'([^\']*)\')',
    flags=re.IGNORECASE,
)
INLINE_SCRIPT_RE = re.compile(
    r"<script(?![^>]*\bsrc=)(?![^>]*application/ld\+json)[^>]*>",
    flags=re.IGNORECASE,
)
INLINE_HANDLER_RE = re.compile(r"<[^>]+?\s(on[a-z]+)\s*=", flags=re.IGNORECASE)
JS_BLOCK_COMMENT_RE = re.compile(r"/\*[\s\S]*?\*/")
JS_LINE_COMMENT_RE = re.compile(r"(?m)(?:^|\s)//.*$")
JS_UNSAFE_DOM_RE = re.compile(r"\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b")
PUB_CARD_RE = re.compile(r'<article[^>]*class="pub-card[^"]*"[^>]*data-tags="([^"]+)"')


def get_tracked_files() -> list[str]:
    """Return sorted git-tracked relative file paths."""
    out = subprocess.check_output(["git", "ls-files"], cwd=ROOT, text=True)
    return [line for line in out.splitlines() if line]


def check_local_links(tracked: list[str]) -> list[str]:
    """Verify every local asset/page reference in tracked HTML and CSS files exists."""
    errors: list[str] = []
    for rel in tracked:
        path = ROOT / rel
        if rel.endswith(".html"):
            txt = path.read_text(encoding="utf-8", errors="replace")
            for match in HTML_ATTR_RE.finditer(txt):
                val = match.group(2).strip()
                if not val or val.startswith(("#", "http://", "https://", "mailto:", "data:")):
                    continue
                clean = val.split("?", 1)[0].split("#", 1)[0]
                if not clean:
                    continue
                target = (ROOT / clean.lstrip("/")) if clean.startswith("/") else (path.parent / clean)
                if target.is_dir():
                    target = target / "index.html"
                if not target.exists():
                    errors.append(f"{rel}: broken {match.group(1)}={val!r}")
        elif rel.endswith(".css"):
            txt = path.read_text(encoding="utf-8", errors="replace")
            for match in CSS_URL_RE.finditer(txt):
                val = match.group(1).strip()
                if not val or val.startswith(("http://", "https://", "data:")):
                    continue
                clean = val.split("?", 1)[0].split("#", 1)[0]
                target = (ROOT / clean.lstrip("/")) if clean.startswith("/") else (path.parent / clean)
                if not target.exists():
                    errors.append(f"{rel}: broken url({val!r})")
    return errors


def check_bibtex_parity(_tracked: list[str]) -> list[str]:
    """Verify inline BibTeX <pre> blocks in index.html match publications.bib."""
    ok, _checked, _updated, errors = check_or_sync_bibtex(
        index_path=ROOT / "index.html",
        bib_path=ROOT / "publications.bib",
        check_only=True,
    )
    if not ok and not errors:
        return ["Inline BibTeX blocks differ from publications.bib."]
    return errors


def check_pub_filter_counts(_tracked: list[str]) -> list[str]:
    """Verify Selected (N), All Listed (M), First / Corr. (L), and counter text match DOM cards."""
    idx = (ROOT / "index.html").read_text(encoding="utf-8")
    tags_list = PUB_CARD_RE.findall(idx)
    total = len(tags_list)
    featured = sum(1 for tags in tags_list if "featured" in tags.split())
    lead = sum(1 for tags in tags_list if "lead" in tags.split())

    errors: list[str] = []
    if f"Selected ({featured})" not in idx:
        errors.append(f"Expected 'Selected ({featured})' filter button in index.html.")
    if f"All Listed ({total})" not in idx:
        errors.append(f"Expected 'All Listed ({total})' filter button in index.html.")
    if f"First / Corr. ({lead})" not in idx:
        errors.append(f"Expected 'First / Corr. ({lead})' filter button in index.html.")
    expected_counter = f"Showing {featured} of {total} listed works"
    if expected_counter not in idx:
        errors.append(f"Expected '{expected_counter}' in #pub-filter-count.")
    return errors


def check_stars_sync(_tracked: list[str]) -> list[str]:
    """Verify static/data/stars.json keys and that every star badge in index.html is visible."""
    min_stars = 0
    stars = json.loads((ROOT / "static/data/stars.json").read_text(encoding="utf-8"))
    repos_map: dict[str, int] = stars.get("repos", {})
    json_repos = set(repos_map.keys())
    idx = (ROOT / "index.html").read_text(encoding="utf-8")
    raw_attr_hits = re.findall(r'\bdata-gh-repo="([^"]+)"', idx)
    badge_matches = re.findall(
        r'<span\s+([^>]*?\bdata-gh-repo="([^"]+)"[^>]*)>(?:&#9733;|★)\s*(\d+)</span>',
        idx,
    )
    html_repos = set(raw_attr_hits)

    errors: list[str] = []
    if len(badge_matches) != len(raw_attr_hits):
        errors.append(
            f"Malformed [data-gh-repo] badge(s) in index.html: parsed {len(badge_matches)} of {len(raw_attr_hits)}."
        )
    missing_in_json = sorted(html_repos - json_repos)
    missing_in_html = sorted(json_repos - html_repos)
    if missing_in_json:
        errors.append(f"Repos in index.html missing from stars.json: {missing_in_json}")
    if missing_in_html:
        errors.append(f"Repos in stars.json unused in index.html: {missing_in_html}")
    for attrs, repo, raw_val in badge_matches:
        fallback_cnt = int(raw_val)
        is_hidden = bool(re.search(r"(?:^|\s)hidden(?:\s|=|$)", attrs))
        should_hide = fallback_cnt < min_stars
        if is_hidden != should_hide:
            state = "have hidden attribute" if should_hide else "not be hidden"
            errors.append(
                f"Fallback star badge for {repo} ({fallback_cnt} stars) must {state} (threshold={min_stars})."
            )
    return errors


def check_csp_and_dom_security(tracked: list[str]) -> list[str]:
    """Verify CSP headers, zero inline JS/handlers, and zero unsafe DOM sinks."""
    errors: list[str] = []
    for rel in tracked:
        path = ROOT / rel
        if rel.endswith(".html"):
            txt = path.read_text(encoding="utf-8")
            csp = CSP_META_RE.search(txt)
            if not csp:
                errors.append(f"{rel}: missing Content-Security-Policy meta tag.")
            else:
                policy = csp.group(1) or csp.group(2) or ""
                if "script-src 'self'" not in policy:
                    errors.append(f"{rel}: CSP missing \"script-src 'self'\".")
                if "upgrade-insecure-requests" in policy.lower():
                    errors.append(f"{rel}: CSP must omit upgrade-insecure-requests for local HTTP.")
            if INLINE_SCRIPT_RE.search(txt):
                errors.append(f"{rel}: inline <script> detected.")
            handlers = INLINE_HANDLER_RE.findall(txt)
            if handlers:
                errors.append(f"{rel}: inline event handler attributes detected: {handlers}")
        elif rel.endswith(".js"):
            txt = path.read_text(encoding="utf-8")
            stripped = JS_BLOCK_COMMENT_RE.sub("", txt)
            stripped = JS_LINE_COMMENT_RE.sub("", stripped)
            sinks = JS_UNSAFE_DOM_RE.findall(stripped)
            if sinks:
                errors.append(f"{rel}: unsafe DOM sink(s) detected: {sinks}")
    return errors


def check_privacy_and_crawlers(tracked: list[str]) -> list[str]:
    """Verify unlisted-path isolation, gitignored private CV, and public CV privacy."""
    errors: list[str] = []
    public_exts = (".html", ".txt", ".xml", ".json", ".bib")
    for rel in tracked:
        if rel == "robots.txt" or not rel.endswith(public_exts):
            continue
        txt = (ROOT / rel).read_text(encoding="utf-8", errors="replace")
        if "omnibuilt-delta" in txt.lower():
            errors.append(f"{rel}: must not reference unlisted 'omnibuilt-delta'.")

    tracked_internal = [rel for rel in tracked if "cv_internal" in rel]
    if tracked_internal:
        errors.append(f"Private CV files must not be tracked: {tracked_internal}")

    for priv_rel in ("static/cv/cv_internal.tex", "static/cv/cv_internal.pdf"):
        proc = subprocess.run(
            ["git", "check-ignore", "-q", priv_rel],
            cwd=ROOT,
        )
        if proc.returncode != 0:
            errors.append(f"{priv_rel} is not ignored by .gitignore.")

    idx_txt = (ROOT / "index.html").read_text(encoding="utf-8")
    for pattern, label in (
        (r"Dept\.?\s*of\s*CIVL", "Dept. of CIVL"),
        (r"Civil and Environmental Engineering", "Civil and Environmental Engineering"),
    ):
        if re.search(pattern, idx_txt, flags=re.IGNORECASE):
            errors.append(f"index.html public affiliation violation ({label}).")

    _pages, _title, cv_errors = verify_cv_pdf(
        ROOT / "static/cv/cv.tex",
        ROOT / "static/cv/cv.pdf",
        is_public=True,
    )
    errors.extend(cv_errors)
    return errors


def check_tracked_images(tracked: list[str]) -> list[str]:
    """Verify every tracked asset under static/img/ is referenced in tracked source files."""
    source_exts = (".html", ".css", ".js", ".json", ".xml", ".txt", ".bib")
    corpus = "\n".join(
        (ROOT / rel).read_text(encoding="utf-8", errors="replace")
        for rel in tracked
        if rel.endswith(source_exts)
    )
    errors: list[str] = []
    for rel in tracked:
        if rel.startswith("static/img/") and rel not in corpus:
            errors.append(f"Unreferenced tracked asset: {rel}")
    return errors


def check_sitemap_and_jekyll_config(_tracked: list[str]) -> list[str]:
    """Verify sitemap.xml local targets exist and _config.yml excludes maintenance files."""
    errors: list[str] = []
    base_url = "https://pointcloudyc.github.io/"
    tree = ET.parse(ROOT / "sitemap.xml")
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    for loc in tree.findall(".//sm:loc", ns):
        url = (loc.text or "").strip()
        if not url.startswith(base_url):
            errors.append(f"sitemap.xml unexpected URL origin: {url!r}")
            continue
        rel = url[len(base_url) :]
        target = (ROOT / "index.html") if not rel else (ROOT / rel)
        if target.is_dir():
            target = target / "index.html"
        if not target.exists():
            errors.append(f"sitemap.xml missing target for {url!r}")

    cfg = (ROOT / "_config.yml").read_text(encoding="utf-8")
    required_excludes = (
        "AGENTS.md",
        "CLAUDE.md",
        "Makefile",
        "scripts",
        ".claude",
        ".github",
        ".gitignore",
        "blog",
    )
    for item in required_excludes:
        if not re.search(rf"(?m)^\s*-\s+{re.escape(item)}\s*$", cfg):
            errors.append(f"_config.yml missing exclude entry: {item}")
    return errors


def check_git_hygiene(_tracked: list[str]) -> list[str]:
    """Run git diff --check to catch whitespace or conflict-marker issues."""
    proc = subprocess.run(["git", "diff", "--check"], cwd=ROOT, capture_output=True, text=True)
    if proc.returncode != 0:
        detail = (proc.stdout + proc.stderr).strip()
        return [f"git diff --check failed:\n{detail}"]
    return []


def main() -> int:
    tracked = get_tracked_files()
    checks: tuple[tuple[str, Callable[[list[str]], list[str]]], ...] = (
        ("Local links", check_local_links),
        ("BibTeX byte-parity", check_bibtex_parity),
        ("Publication filter counts", check_pub_filter_counts),
        ("GitHub stars sync", check_stars_sync),
        ("CSP & DOM security", check_csp_and_dom_security),
        ("Privacy & crawler boundaries", check_privacy_and_crawlers),
        ("Tracked static/img usage", check_tracked_images),
        ("Sitemap & Jekyll config", check_sitemap_and_jekyll_config),
        ("Git whitespace hygiene", check_git_hygiene),
    )

    all_errors: list[str] = []
    for name, fn in checks:
        errs = fn(tracked)
        if errs:
            print(f"[FAIL] {name}")
            for err in errs:
                print(f"  - {err}")
            all_errors.extend(errs)
        else:
            print(f"[PASS] {name}")

    if all_errors:
        print(f"\nVerification failed with {len(all_errors)} issue(s).", file=sys.stderr)
        return 1

    print(f"\nAll {len(checks)} checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
