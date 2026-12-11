# AI Radar

Personal 24/7 AI intelligence & career development platform (Phase 1: Source Registry & Connectivity Probe).

## Setup (Local Development)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
```

## Phase 1 Commands

```bash
# Validate all YAML source registries under config/sources/
ai-radar validate

# Probe live connectivity and feed/API parsability for candidate sources
ai-radar probe

# Filter probe by category (e.g. company, media, community, opensource, research, jobs, learning)
ai-radar probe --category jobs

# Run unit tests and linter
pytest
ruff check .
```
