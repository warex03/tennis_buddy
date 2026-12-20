# Tennis Buddy — helpers for short-balls (tennis reels) and match-point (tournament app)
#
# Usage:
#   make              # same as make help
#
#   make up           # start match-point in live-reload dev mode on http://localhost:3000
#   make up -- --build # pass flags/services to `docker compose up` (or `make up ARGS='--build'`)
#   make dev          # alias for make up
#   make logs         # follow container logs
#   make down         # stop and remove containers
#
#   make build        # build the tennis-reels image
#   make run          # process ./short-balls/inputs → ./short-balls/reels
#   make dry-run      # analyse only; write cut-list CSV, no encoding
#   make run ARGS='--keep 0.4 --mute'
#   make run INPUT=inputs/1.MP4
#   make shell        # interactive shell in the container

COMPOSE := docker compose
SERVICE := tennis-reels

# Host identity for container entrypoint chown (bind mounts stay writable)
export UID := $(shell id -u)
export GID := $(shell id -g)

# Default input path inside the container (host: short-balls/inputs)
INPUT ?= inputs
ARGS  ?=

# Allow positional args after `make up` / `make dev` (e.g. `make up -- --build` or `make up match-point`)
ifneq ($(filter up dev,$(firstword $(MAKECMDGOALS))),)
  UP_ARGS := $(wordlist 2,$(words $(MAKECMDGOALS)),$(MAKECMDGOALS))
  .PHONY: $(UP_ARGS)
  $(eval $(filter-out %=%,$(UP_ARGS)):;@:)
  Makefile: ;
  %:: ; @:
endif

.PHONY: help up dev logs down build run dry-run shell

help:
	@echo "Whole project:"
	@echo "  make up [ARGS='...']    Start match-point in live-reload dev mode (http://localhost:3000)"
	@echo "  make dev                Same as make up"
	@echo "  make logs               Follow container logs"
	@echo "  make down               Stop and remove containers"
	@echo ""
	@echo "short-balls targets:"
	@echo "  make build              Build the tennis-reels Docker image"
	@echo "  make run                Encode reels from short-balls/inputs"
	@echo "  make dry-run            Analyse + cut-list CSV only (no encode)"
	@echo "  make shell              Open a shell in the container"
	@echo ""
	@echo "Settings: copy match-point/.env.example to match-point/.env (MATCH_POINT_PORT=8080 make up changes the port)"
	@echo ""
	@echo "Variables:"
	@echo "  ARGS='...'              Extra flags passed to docker compose up (with make up) or tennis_reels.py (with make run)"
	@echo "  INPUT=inputs            Input file or folder (container path)"
	@echo ""
	@echo "Examples:"
	@echo "  make up"
	@echo "  make up -- --build"
	@echo "  make up ARGS='--build -d'"
	@echo "  make run"
	@echo "  make dry-run INPUT=inputs/1.MP4"
	@echo "  make run ARGS='--keep 0.4 --mute'"

# Services with a profile in docker-compose.yml (one-shot tools such as tennis-reels) are left out
up:
	$(COMPOSE) up $(UP_ARGS) $(ARGS)

dev: up

logs:
	$(COMPOSE) logs -f

down:
	$(COMPOSE) down

build:
	$(COMPOSE) build $(SERVICE)

run:
	$(COMPOSE) run --rm $(SERVICE) -i $(INPUT) $(ARGS)

dry-run:
	$(COMPOSE) run --rm $(SERVICE) -i $(INPUT) --dry-run $(ARGS)

shell:
	$(COMPOSE) run --rm --entrypoint /bin/sh $(SERVICE)
