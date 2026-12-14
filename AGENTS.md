---
name: tasks-cli
description: Wrikka tasks — standalone task board CLI + ratatui TUI over a SQLite store (status, priority, tags, assignee, project, due dates, dependencies, recurrence)
related:
  - follow-agents-md
  - follow-monorepo
---

# AGENTS.md — apps/tasks

## Goal

Standalone task board — CLI + ratatui TUI over a SQLite store, clean
architecture. Tasks carry status, priority, tags, assignee, project,
due dates, dependencies and recurrence. See `README.md` for the full
surface. `ui/` hosts `@wrikka/tasks-ui`, the desktop Tasks+Agents
feature package (see `ui/AGENTS.md`) — it only builds inside the
platform checkout via the explicit `apps/tasks/ui` workspace entry.

## Scope

- Standalone crate: own `Cargo.toml` + `Cargo.lock` — NOT a bun/moon
  workspace and NOT part of the root cargo workspace.
- Entry points: `src/lib.rs` + `src/main.rs`.
- `ui/` is a bun workspace package (`@wrikka/tasks-ui`) with its own
  `package.json`/`AGENTS.md` — unrelated to the crate build.
- `src/mcp/` is the crate's MCP stdio server (`tasks mcp`,
  JSON-RPC 2.0) — an optional surface alongside the TUI/CLI, same
  pattern as the sibling CLI submodules.
- No `ext/` directory — the crate has no nshm native module.

## Rules

- Keep the clean-architecture layering; `domain/` stays pure.
- Path deps use `../../packages/rs-lib-*` (e.g.
  `ratatui-ui = { path = "../../packages/rs-lib-ratatui-ui" }`), which
  resolves only inside the platform checkout — a standalone clone of
  `newkub/tasks` cannot build the crate (same constraint as `ui/`).

## Expected Outcome

- `cargo test` green inside the platform checkout.
