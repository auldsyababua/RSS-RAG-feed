# rag-feeds

Local ingestion + Qdrant corpus + cited RAG chatbot

## Overview

This project polls ~15 RSS feeds every 30 minutes, ingests new items into local Qdrant, and provides a chatbot that answers with source citations (URLs/titles/timestamps).

## Features

- **RSS/Podcast ingestion**: Poll RSS feeds with conditional requests (ETag/Last-Modified)
- **YouTube transcripts**: Extract subtitles via yt-dlp (captions-first, ASR fallback planned)
- **Web articles**: Extract content using Readability
- **Vector storage**: Qdrant for semantic search
- **Citations**: Every answer includes source references
- **Native agent skills**: Deterministic tools for adding sources and URLs

## Prerequisites

- Node.js >= 20.0.0
- pnpm >= 9.0.0
- Qdrant (running locally on port 6333)
- Dragonfly/Redis (running locally on port 6379)
- yt-dlp (for YouTube transcripts)
- ffmpeg (often needed by yt-dlp)

## Quick Start

```bash
# Install dependencies
make install

# Build all packages
make build

# Run database migrations
make migrate

# Validate configuration and connectivity
make validate

# Start all services (in separate terminals)
make api       # API server on port 3000
make worker    # Background job processor
make scheduler # Job scheduler
```

## Project Structure

```
rag-feeds/
├── apps/
│   ├── api/          # Fastify API server
│   ├── worker/       # BullMQ job processor
│   └── scheduler/    # Job scheduler
├── packages/
│   ├── config/       # Zod schemas + YAML loader
│   ├── core/         # Types + document models
│   ├── observability/# Logger + Prometheus metrics
│   ├── qdrant/       # Qdrant client + search
│   ├── fetchers/     # RSS, YouTube, Web fetchers
│   ├── chunking/     # Text chunking
│   └── skills/       # Native agent skills
├── config/
│   ├── sources.yaml  # RSS feeds and sources
│   └── routing.yaml  # URL routing rules
├── data/
│   └── metadata.db   # SQLite operational state
└── scripts/
    ├── migrate.ts    # Database migration
    ├── backfill.ts   # Trigger backfill
    └── validate.ts   # Validation checks
```

## API Endpoints

### Chat

```bash
POST /chat
{
  "message": "What are the latest AI developments?",
  "group": "ai-dev",  # optional
  "top_k": 5          # optional
}
```

Response:
```json
{
  "answer": "Based on the retrieved documents...",
  "citations": [
    {
      "title": "Article Title",
      "url": "https://...",
      "published_at": "2024-01-01T00:00:00Z",
      "chunk_id": "abc123:0"
    }
  ]
}
```

### Admin

```bash
# Add a new source
POST /admin/add-source
{
  "url": "https://example.com/feed",
  "group": "tech",
  "type": "rss"  # optional, auto-detected
}

# Ingest a single URL
POST /admin/ingest-url
{
  "url": "https://example.com/article",
  "group": "tech"  # optional
}
```

### Metrics

```bash
GET /metrics  # Prometheus format
```

## Configuration

### sources.yaml

```yaml
groups:
  - id: ai-dev
    title: "AI Dev"

sources:
  - id: my-feed
    type: rss
    group: ai-dev
    url: "https://example.com/feed"

polling:
  interval_minutes: 30
  backfill:
    max_items_per_source: 50
```

### routing.yaml

```yaml
rules:
  - match:
      host: "youtube.com"
    handler: "youtube"
  - match:
      regex: "(feed|rss|atom)"
    handler: "rss"

defaults:
  group: "ai-dev"
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `CONFIG_DIR` | `./config` | Config files directory |
| `DB_PATH` | `./data/metadata.db` | SQLite database path |
| `REDIS_HOST` | `127.0.0.1` | Dragonfly/Redis host |
| `REDIS_PORT` | `6379` | Dragonfly/Redis port |
| `QDRANT_HOST` | `127.0.0.1` | Qdrant host |
| `QDRANT_PORT` | `6333` | Qdrant port |
| `QDRANT_COLLECTION` | `rag-feeds` | Qdrant collection name |
| `API_PORT` | `3000` | API server port |
| `WORKER_CONCURRENCY` | `5` | Worker concurrency |
| `LOG_LEVEL` | `info` | Log level |

## TODO (V1)

- [ ] Replace placeholder embedding function with actual model
- [ ] Replace placeholder LLM function with actual model
- [ ] Add Playwright fallback for JS-heavy sites
- [ ] Add whisper.cpp pipeline for videos without subtitles
- [ ] Add mem0 integration for ops memory

## License

MIT
