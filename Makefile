.PHONY: install build dev validate migrate backfill clean

# Install dependencies
install:
	pnpm install

# Build all packages
build:
	pnpm build

# Run in development mode (all services)
dev:
	pnpm dev

# Validate configuration and connectivity
validate:
	pnpm validate

# Run database migrations
migrate:
	pnpm migrate

# Trigger backfill for all sources
backfill:
	pnpm backfill

# Start API server
api:
	cd apps/api && pnpm dev

# Start worker
worker:
	cd apps/worker && pnpm dev

# Start scheduler
scheduler:
	cd apps/scheduler && pnpm dev

# Clean build artifacts
clean:
	rm -rf node_modules
	rm -rf apps/*/dist
	rm -rf packages/*/dist
	rm -rf .turbo

# Full setup: install, build, migrate
setup: install build migrate
	@echo "Setup complete! Run 'make validate' to check connectivity."
