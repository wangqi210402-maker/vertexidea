# INDEXING

Keep code intelligence indexes usable for impact-aware edits (GitNexus + Codegraph).

## When

- After scaffold or large structural moves
- Before renaming / deleting widely used symbols
- When the plan or workflow requires graph-backed impact checks

## Bootstrap (once per machine/repo state)

```bash
# If repo not initialized:
git init

# GitNexus symbol/impact graph
npx gitnexus analyze

# Codegraph SQLite explore index (project-local .codegraph/)
codegraph init
```

Re-run analyze / refresh when package layout or public APIs change substantially.

## Before symbol edits

1. Prefer GitNexus **impact** / **context** (or MCP equivalents) on the target symbol.
2. Prefer Codegraph **explore** for call paths + blast radius when available.
3. If indexes are missing or stale, say so and fall back to careful search — do not pretend graph coverage.

## Do not

- Block tiny doc-only edits on missing indexes.
- Commit secrets or huge binary artifacts into the graph workspace.
- Treat graph output as authorization to edit sibling-owned packages.
