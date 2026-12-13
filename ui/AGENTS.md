---
name: tasks-ui
description: Tasks + agents app feature for Wrikka Desktop — task lists (board/calendar/gantt/dashboard…) and the agents job surface (plans, runners, triggers, approvals) with the TasksApp entry; lives inside the apps/tasks submodule at ui/
related:
  - follow-agents-md
  - follow-monorepo
---

# AGENTS.md — apps/tasks/ui (@wrikka/tasks-ui)

## Goal

`@wrikka/tasks-ui` is the Tasks + Agents space of the Wrikka Desktop
launcher — task lists (board/calendar/gantt/dashboard/matrix/workload…)
plus the agents job surface (plans, runners, triggers, approvals,
memory, versions) and the `TasksApp` entry. It lives inside the
`apps/tasks` git submodule (`newkub/tasks`) at `ui/` — the Rust
`tasks` CLI/TUI crate is the sibling `src/` at the submodule root.

## Scope

- This directory is a bun workspace member via the explicit
  `"apps/tasks/ui"` entry in the platform root `package.json` and
  `.moon/workspace.yml` `projects.globs` — the `apps/*` glob does NOT
  descend into the submodule, so the explicit entry is required for
  moon/bun to see it (project id `tasks/ui`).
- Only builds inside the platform checkout: imports reach
  `packages/app-sdk` and sibling `apps/*` by relative path, one level
  deeper than before the merge (`../../../../../packages/...`). A
  standalone clone of `newkub/tasks` cannot typecheck `ui/`.
- Layout: clean-arch slices under `src/` —
  `domain/` (tasks domain/types), `config/` (agents runner acts,
  `agents-seed.ts` — the first-run agents demo seed moved here from
  `apps/desktop`'s demo-seed), `infra/` (agents-core/engine/exec/
  runners/xspace, …), `shared/` (`agents-util`), and
  `presentation/TasksApp.tsx` +
  `presentation/modules/{tasks,agents}/`.
- Entry contract: `TasksApp` takes `{ winId, space, itemId }`; mounted
  by `apps/desktop/src/presentation/modules/apps/TasksApp.tsx`, which
  re-exports it and seeds demo tasks shell-side (`seedTasks`).

## Rules

- May import `packages/app-sdk`
  (`../../../../../packages/app-sdk/src/...`) and sibling `apps/*`
  via relative paths. Zero reach-backs into `apps/desktop` remain —
  `seedAgents`/`DEMO_PLANS` moved to `src/config/agents-seed.ts`.
- `check` is a stub — typechecked inside `nsh check` of `apps/desktop`;
  `lint` is biome.
- UI changes here require a submodule commit+push BEFORE the platform
  repo can reference them — two-repo atomicity.

## Expected Outcome

- `bun run lint` clean; `TasksApp` resolves inside `nsh check` of
  `apps/desktop`. The `tasks` Rust crate at the submodule root is
  unaffected by `ui/` changes.
