# CLAUDE.md

## Repository identity

This is `PointCloudYC/pointcloudyc.github.io`, the plain HTML/CSS/JavaScript source for https://pointcloudyc.github.io/. `main` is the deployment branch. The separate `PointCloudYC/MyAcademicSite` repository contains an older Astro implementation and is not the live site.

The active local checkout is the project root, `/Users/ychao/Projects/MyAcademicSite/`. The former `output/pointcloudyc.github.io/` checkout was promoted here on November 30, 2026 with its Git history intact. The old Astro project, its Git history, linked worktrees and other local materials are preserved in `.legacy-astro-backup/20261130/`; that archive is ignored by this repository and must not be published or used as the active source.

Before editing, verify the Git remote/latest branch and compare the live homepage with this checkout. Preserve the existing design unless the user explicitly requests a redesign. Do not import the old Astro layout or use its preview as evidence of the current site.

## Structure and CV

- `index.html`: homepage content; `stylesheet.css` and `static/js/`: shared presentation and interactions.
- `blog/`, `industrial3d/`, `omnibuilt-delta/`, `progress_monitor/`: existing separate pages; avoid unrelated edits.
- `static/cv/cv.tex`: canonical editable CV source; `static/cv/cv.pdf`: public download. Always edit TeX first, compile with `latexmk -pdf -interaction=nonstopmode -halt-on-error cv.tex` in `static/cv/`, and inspect rendered pages before publishing. The TeX was reconstructed from the published July 2026 PDF in November 2026 and is now versioned here.
- Use `static/cv/cv.tex` and `static/cv/cv.pdf` directly; there are no active root-level or `public/` CV mirrors.
- Verify paper titles, authorship roles, links and statuses. Label submissions and manuscripts in preparation accurately; do not invent results or publication links.

## Checks and deployment

Preview from this project root with `uv run --no-project python -m http.server 4321 --bind 127.0.0.1`. The `.claude/launch.json` configuration uses this static preview; no Astro or npm build is required. Check local links, desktop/mobile layout, CV text/rendering, and `git diff --check`. Use a fresh code-review subagent before committing. Create new commits; never amend, force-push or bypass hooks unless explicitly asked. Push only when authorized, then verify GitHub Pages and the public artifact.
