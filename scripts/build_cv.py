#!/usr/bin/env python3
"""Compile public or internal CV PDF, clean artifacts, verify metadata/privacy, and render PNGs."""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CV_DIR = ROOT / "static" / "cv"
PREVIEW_BASE = Path("/tmp/myacademicsite-cv-preview")
BUILD_ARTIFACT_EXTS: tuple[str, ...] = (
    ".aux",
    ".fdb_latexmk",
    ".fls",
    ".log",
    ".out",
    ".synctex.gz",
)
PUBLIC_PRIVACY_PATTERNS: tuple[tuple[str, str], ...] = (
    (r"\bRMB\b", "RMB grant amount"),
    (r"HK\$", "HK$ grant amount"),
    (r"under review", "under review status"),
    (r"in preparation", "in preparation status"),
    (r"Dept\.?\s*of\s*CIVL", "Dept. of CIVL"),
    (r"Civil and Environmental Engineering", "Civil and Environmental Engineering"),
    (r"x\.com", "x.com link/handle"),
    (r"@yinchaoonline", "@yinchaoonline handle"),
)
UPDATED_MACRO_RE = re.compile(r"\\newcommand\{\\cvupdated\}\{([^}]+)\}")


def clean_latex_artifacts(cv_dir: Path, stem: str) -> None:
    """Remove LaTeX auxiliary files for the given document stem."""
    for ext in BUILD_ARTIFACT_EXTS:
        artifact = cv_dir / f"{stem}{ext}"
        if artifact.exists():
            artifact.unlink()


def extract_pdf_metadata(pdf_path: Path) -> tuple[int, str]:
    """Read page count and Title from pdfinfo output."""
    out = subprocess.check_output(["pdfinfo", str(pdf_path)], text=True)
    pages_match = re.search(r"(?m)^Pages:\s+(\d+)\s*$", out)
    title_match = re.search(r"(?m)^Title:\s*(.*)$", out)
    if not pages_match:
        raise RuntimeError(f"Could not parse page count from pdfinfo for {pdf_path}")
    pages = int(pages_match.group(1))
    title = title_match.group(1).strip() if title_match else ""
    return pages, title


def verify_cv_pdf(tex_path: Path, pdf_path: Path, is_public: bool) -> tuple[int, str, list[str]]:
    """Verify PDF page count, Title expansion, footer dates, and public privacy rules."""
    errors: list[str] = []
    if not tex_path.exists():
        return 0, "", [f"Missing TeX source: {tex_path}"]
    if not pdf_path.exists():
        return 0, "", [f"Missing PDF output: {pdf_path}"]

    tex_text = tex_path.read_text(encoding="utf-8")
    updated_match = UPDATED_MACRO_RE.search(tex_text)
    if not updated_match:
        errors.append(f"Missing \\newcommand{{\\cvupdated}}{{...}} in {tex_path.name}.")
        expected_updated = ""
    else:
        expected_updated = updated_match.group(1).strip()

    pages, title = extract_pdf_metadata(pdf_path)
    if not title or "\\" in title:
        errors.append(f"Invalid PDF Title metadata in {pdf_path.name}: {title!r}")

    raw_text = subprocess.check_output(["pdftotext", str(pdf_path), "-"], text=True)
    normalized = re.sub(r"\s+", " ", raw_text)

    if expected_updated:
        expected_footer = f"Last updated: {expected_updated}"
        footer_hits = normalized.count(expected_footer)
        if footer_hits != pages:
            errors.append(
                f"{pdf_path.name}: expected {pages} occurrences of {expected_footer!r}, found {footer_hits}."
            )

    if is_public:
        pdf_uris = " ".join(
            m.decode("latin1", errors="ignore")
            for m in re.findall(rb"/URI\s*\(([^)]+)\)", pdf_path.read_bytes())
        )
        audit_text = f"{normalized} {pdf_uris}"
        for pattern, label in PUBLIC_PRIVACY_PATTERNS:
            hits = re.findall(pattern, audit_text, flags=re.IGNORECASE)
            if hits:
                errors.append(f"{pdf_path.name} privacy violation ({label}): matched {hits!r}")

    return pages, title, errors


def render_preview_pngs(pdf_path: Path, stem: str) -> list[Path]:
    """Render PDF pages to PNG in /tmp/myacademicsite-cv-preview/<stem>/."""
    out_dir = PREVIEW_BASE / stem
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    prefix = out_dir / "page"
    subprocess.run(
        ["pdftoppm", "-png", "-r", "150", str(pdf_path), str(prefix)],
        check=True,
    )
    return sorted(out_dir.glob("page-*.png"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=("public", "internal"), help="Which CV to build.")
    parser.add_argument(
        "--render-png",
        action="store_true",
        help="Render PDF pages to PNGs in /tmp/myacademicsite-cv-preview/.",
    )
    args = parser.parse_args()

    is_public = args.target == "public"
    stem = "cv" if is_public else "cv_internal"
    tex_path = CV_DIR / f"{stem}.tex"
    pdf_path = CV_DIR / f"{stem}.pdf"

    if not tex_path.exists():
        print(f"ERROR: {tex_path} does not exist.", file=sys.stderr)
        return 1

    cmd = ["latexmk", "-pdf", "-interaction=nonstopmode", "-halt-on-error", tex_path.name]
    proc = subprocess.run(cmd, cwd=CV_DIR, capture_output=True, text=True)
    if proc.returncode != 0:
        print(proc.stdout[-2000:], file=sys.stderr)
        print(proc.stderr[-2000:], file=sys.stderr)
        return proc.returncode

    clean_latex_artifacts(CV_DIR, stem)

    pages, title, errors = verify_cv_pdf(tex_path, pdf_path, is_public=is_public)
    print(f"Built {pdf_path.relative_to(ROOT)}: {pages} pages, Title={title!r}")

    if args.render_png:
        pngs = render_preview_pngs(pdf_path, stem)
        for png in pngs:
            print(f"Rendered preview: {png}")

    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
