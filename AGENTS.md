# AGENTS.md

## Repository identity

This is `PointCloudYC/pointcloudyc.github.io`, the plain HTML/CSS/JavaScript source for https://pointcloudyc.github.io/. `main` is the deployment branch. The separate `PointCloudYC/MyAcademicSite` repository contains an older Astro implementation and is not the live site.

The active local checkout is the project root, `/Users/ychao/Projects/MyAcademicSite/`. The former `output/pointcloudyc.github.io/` checkout was promoted here on November 30, 2026 with its Git history intact. The old Astro project, its Git history, linked worktrees and other local materials are preserved in `.legacy-astro-backup/20261130/`; that archive is ignored by this repository and must not be published or used as the active source.

Before editing, verify the Git remote/latest branch and compare the live homepage with this checkout. Preserve the existing design unless the user explicitly requests a redesign. Do not import the old Astro layout or use its preview as evidence of the current site.

## Structure and CV

- `index.html`: homepage content; `stylesheet.css` and `static/js/`: shared presentation and interactions.
- Homepage boundaries: stay English-only; use a single portrait (`chaoyin2.webp`, no family photo switcher); keep the hero bio concise (omit M.Phil. advisor) with `bio.txt` as the quiet third-person speaker bio and a single understated personal line above the footer; default Publications to `Selected (6)` lead flagships with `All Listed (15)` while keeping `publications.bib` complete (all entries) and inline `<pre>` BibTeX byte-identical to `publications.bib`.
- Keep Grants, Peer-Reviewed Conference Papers, Book Chapter, and Teaching & Mentoring off `index.html` (remove nodes from DOM rather than setting `hidden`, because `static/js/homepage.js` unhides matching `.pub-group` blocks on filter clicks). Preserve `.links` CSS compatibility for `404.html`.
- `blog/`, `industrial3d/`, `omnibuilt-delta/`: existing separate pages; avoid unrelated edits. Never link `/omnibuilt-delta/` (`robots.txt` disallows it) from public pages.
- `static/cv/cv.tex` -> `static/cv/cv.pdf`: public general-audience CV (`Dr. Chao YIN`, omit Dept. of CIVL and X, 10-section order with public arXiv preprint first, **never** include `RMB`/`HK$` grant amounts or under-review/in-preparation titles). Both `cv.tex` and `cv_internal.tex` share public styling/macros via `static/cv/cv-common.tex` and read `\cvupdated` for both `\fancypagestyle{firstpage}` and `\pagestyle{fancy}` footers. Always edit TeX first, compile via `make cv` (which compiles, cleans build artifacts, runs `pdftotext` privacy/footer checks, and renders PNGs in `/tmp/myacademicsite-cv-preview/`), and inspect rendered PNG pages before publishing.
- `static/cv/cv_internal.tex` -> `static/cv/cv_internal.pdf`: private full-detail job/grant dossier, strictly gitignored via `/static/cv/cv_internal.*` in `.gitignore` (contains exact grant amounts, under-review/in-prep manuscripts, full affiliation, M.Phil. advisor, expanded teaching/mentoring, and `References`). Compile via `make cv-internal`, and confirm `git check-ignore` and `pdftotext` privacy checks before committing.
- LaTeX numbering: wrap reverse-chronological `enumitem` labels in `\DeclareRobustCommand{\revlabel}[2]{[#1\the\numexpr#2-\value{enumi}\relax]}` (raw `\the\numexpr...\value{enumi}\relax` in `label=` crashes `pdflatex`).
- Use `static/cv/cv.tex` and `static/cv/cv.pdf` directly; there are no active root-level or `public/` CV mirrors.
- Verify paper titles, authorship roles (`Project Manager` on AEII 2026 & CIC AI Award 2026; primary email `cyinac@connect.ust.hk`), DOIs via CrossRef, and statuses. When syncing GitHub (`PointCloudYC` profile/README), omit X.

## Checks and deployment

Preview from this project root with `make preview` (`uv run --no-project python -m http.server 4321 --bind 127.0.0.1`). Use `Makefile` targets for routine maintenance: `make sync-bib` to sync inline `<pre>` BibTeX blocks in `index.html` from `publications.bib`, `make cv` / `make cv-internal` to rebuild and verify CVs, `make check` to run all read-only verification checks (`scripts/check_site.py`), `make clean` to remove build artifacts and local clutter, and `make verify-live` to check live byte parity. Keep `_config.yml` excluding `AGENTS.md`, `CLAUDE.md`, `Makefile`, and `scripts`, keep CSP `script-src 'self'` with zero inline JS / `on*=` / `innerHTML`, and omit `upgrade-insecure-requests` so local HTTP preview works. Check local links, desktop/mobile layout, whitespace-normalized `pdftotext` CV audits, rendered CV PNGs, and `git diff --check`. Use a fresh code-review subagent before committing. Create new commits; never amend, force-push or bypass hooks unless explicitly asked (if local `main` diverges via a patch-identical commit, rebase onto `origin/main` before pushing). Push only when authorized, then verify GitHub Pages byte parity with `make verify-live` (`curl -fsSL --retry 3`).
