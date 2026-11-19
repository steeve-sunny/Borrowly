COMPOSE ?= docker compose
PORT ?= 3000
export PORT

.PHONY: build test run stop logs clean

build:
	$(COMPOSE) build

test: build
	$(COMPOSE) up -d --wait db
	$(COMPOSE) run --rm -e NODE_ENV=test api npm test

run: build
	$(COMPOSE) up -d --wait
	@echo "App running at http://localhost:$(PORT)"

stop:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f

clean:
	$(COMPOSE) down -v --remove-orphans
