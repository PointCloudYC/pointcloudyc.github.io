UV_RUN := uv run --no-project python

.PHONY: help preview check sync-bib cv cv-internal verify-live clean

help:
	@echo "Targets:"
	@echo "  make preview      Serve local site at http://127.0.0.1:4321/"
	@echo "  make check        Run all read-only site, link, BibTeX, CSP, and CV checks"
	@echo "  make sync-bib     Sync inline <pre> BibTeX blocks in index.html from publications.bib"
	@echo "  make cv           Build public static/cv/cv.pdf, clean TeX artifacts, verify & render PNGs"
	@echo "  make cv-internal  Build private static/cv/cv_internal.pdf, clean TeX artifacts, verify & render PNGs"
	@echo "  make verify-live  Verify byte parity with live https://pointcloudyc.github.io/"
	@echo "  make clean        Remove LaTeX build artifacts, .DS_Store, and .playwright-mcp/"

preview:
	$(UV_RUN) -m http.server 4321 --bind 127.0.0.1

check:
	$(UV_RUN) scripts/check_site.py

sync-bib:
	$(UV_RUN) scripts/sync_bibtex.py

cv:
	$(UV_RUN) scripts/build_cv.py public --render-png

cv-internal:
	$(UV_RUN) scripts/build_cv.py internal --render-png

verify-live:
	@for f in index.html publications.bib bio.txt llms.txt static/cv/cv.pdf; do \
		tmp=$$(mktemp); \
		curl -fsSL --retry 3 "https://pointcloudyc.github.io/$$f" -o "$$tmp" || { rm -f "$$tmp"; exit 1; }; \
		cmp -s "$$f" "$$tmp" && echo "[MATCH] $$f" || { echo "[DIFF] $$f"; rm -f "$$tmp"; exit 1; }; \
		rm -f "$$tmp"; \
	done

clean:
	rm -f static/cv/*.aux static/cv/*.fdb_latexmk static/cv/*.fls static/cv/*.log static/cv/*.out static/cv/*.synctex.gz
	rm -rf scripts/__pycache__ .playwright-mcp
	find . -maxdepth 4 -not -path './.legacy-astro-backup/*' -not -path './.git/*' -name '.DS_Store' -delete
