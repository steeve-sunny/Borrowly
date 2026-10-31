.PHONY: build test run clean help

PORT ?= 3000
SITE = prototype

help:
	@echo "make build | test | run | clean   (PORT=$(PORT))"

build:
	@test -f $(SITE)/index.html || (echo "missing $(SITE)/index.html" && exit 1)
	@echo "build ok: static site, nothing to compile"

test: build
	@test -s $(SITE)/index.html || (echo "FAIL: index.html is empty" && exit 1)
	@grep -qi "<html" $(SITE)/index.html || (echo "FAIL: index.html has no <html> tag" && exit 1)
	@echo "test ok: index.html exists and looks like HTML"

run: build
	@echo "Serving $(SITE) at http://localhost:$(PORT)"
	python3 -m http.server $(PORT) --directory $(SITE)

clean:
	rm -rf __pycache__ .pytest_cache
