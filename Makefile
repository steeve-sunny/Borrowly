.PHONY: build test run clean help

PORT ?= 3000
SITE = prototype

help:
	@echo "make build | test | run | clean   (PORT=$(PORT))"

build:
	docker compose build

test: build
	docker compose run --rm --no-deps api sh -c 'test -s index.html && grep -qi "<html" index.html && echo "test ok: index.html exists and looks like HTML"'

run: build
	@echo "Serving at http://localhost:$(PORT)"
	PORT=$(PORT) docker compose up

clean:
	docker compose down -v
	rm -rf __pycache__ .pytest_cache
