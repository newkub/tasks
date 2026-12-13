# cli-tasks

A standalone task board — CLI + ratatui TUI over a SQLite store, clean architecture. Tasks carry status, priority, tags, assignee, project, due dates, dependencies, and recurrence.

[API References](#api-references) · [Development](#development) · [License](#license)

## Introduction

A local-first task manager — add, filter, schedule, and recur tasks from shell or TUI.

`cli-tasks` persists tasks in `<data-dir>/tasks.db` (SQLite via rusqlite) behind clean-architecture ports. Bare `cli-tasks` opens the ratatui board; subcommands give scriptable `--json` output with filters for status, priority, tag, assignee, and project.

## Features

The capability set of the crate.

| Feature | Description | Concept | Principle |
|---|---|---|---|
| Task CRUD | `add`/`edit`/`show`/`rm`/`done`/`move` by id or title | `TasksUseCase` | Title-or-id addressing |
| Filters & Search | `list` by status/priority/tag/assignee/project; `search` title/notes/tags | query args → SQL | Find fast, no index service |
| Scheduling | `--due YYYY-MM-DD`, `due [--within Nd] [--overdue]` | due-window queries | Know what's late |
| Dependencies | `dep add/rm/list` — task A depends on B | dep edges in sqlite | Blocked-work visibility |
| Recurrence | `--every daily/weekly/monthly/<n>d/<n>w` | interval field | Repeat without re-adding |
| Portability | `export`/`import` JSON dump and restore | JSON round-trip | Backup and migrate |
| Dual Mode | Bare `cli-tasks`/`tui` → ratatui TUI; subcommands → `--json` | `cli::dispatch` | Same store, two surfaces |
| Clean Architecture | `domain → application → adapters → presentation` | `TaskStore` port + sqlite adapter | Store swappable |

## How it Works

`cli::dispatch` parses argv into commands; `TasksUseCase` runs operations through the `TaskStore` port; the sqlite adapter owns `tasks.db`; the TUI renders the same use case.

```text
argv ──► cli::dispatch ──► Outcome::Interactive → presentation::tui (ratatui board)
                     └──► Outcome::Done         → cli::cmds → TasksUseCase
                                                              │ port TaskStore
                                                              ▼
                                              adapters::sqlite → <data>/tasks.db
data dir: tasks.db · settings   (CLI_TASKS_HOME, default ~/cli-tasks)
```

## Get Started

Prerequisites — Rust 1.70+ (`rustup`); verify with `cargo --version`.

```bash
git clone https://github.com/wrikka/cli-tasks && cd cli-tasks
cargo build --release
./target/release/cli-tasks add "write readme" --priority high --due 2026-12-20
./target/release/cli-tasks list --status todo --json
```

Expected: a task row in `~/cli-tasks/tasks.db` and a JSON list entry.

## Usage

Subcommands for scripting; bare invocation for the TUI.

### TUI

```bash
cli-tasks          # interactive task board
cli-tasks tui      # explicit
```

### CLI

```bash
cli-tasks list [filters] [--json]    # --status/--priority/--tag/--assignee/--project
cli-tasks add <title> [--status s] [--priority p] [--desc t] [--due YYYY-MM-DD]
                       [--project p] [--assignee a] [--tags a,b] [--every daily|weekly|<n>d]
cli-tasks edit <id|title> [--title t] [--status s] [--priority p] [--desc t]
                       [--due d] [--project p] [--assignee a] [--tags a,b] [--every e]
cli-tasks search <query> [--json]
cli-tasks export [--out file]         # dump all tasks as JSON
cli-tasks import <file>               # restore from a JSON export
cli-tasks stats [--project p] [--json]
cli-tasks due [--within Nd] [--overdue] [--json]
cli-tasks dep add|rm <a> <b>          # a depends on b
cli-tasks dep list <id|title>
cli-tasks done <id|title>
cli-tasks rm <id|title>
cli-tasks move <id|title> <todo|doing|done>
cli-tasks show <id|title>
```

## Configuration

Data dir, storage, and task fields.

| Variable / file | Required | Purpose |
|---|---|---|
| `--data-dir <dir>` / `CLI_TASKS_HOME` | no | Data directory (default `~/cli-tasks`) |
| `<data>/tasks.db` | — | SQLite task store (created on first run) |
| `<data>/settings.json` | no | Key→value settings |
| `--status` | no | `todo`/`doing`/`done` (list/add/edit) |
| `--priority` | no | `low`/`med`/`high` or `0`/`1`/`2` |
| `--due` / `--within` / `--overdue` | no | Due date and due-soon window |
| `--tags` / `--project` / `--assignee` / `--every` | no | Task metadata fields |
| `--json` / `--out` | no | Machine output / export destination |

## For Agents

Agent-facing contract for contributors.

- `src/application/ports.rs` — `TaskStore` port trait
- `src/cli/mod.rs` `print_usage` — canonical command surface
- `<data>/tasks.db` — SQLite schema; `export`/`import` give a JSON interchange format agents can use without the CLI

## API References

Subcommands and flags.

### `cli-tasks <command>`

| API | Option | Description |
|---|---|---|
| `cli-tasks <command>` | `--` | `tui`, `list`, `add`, `edit`, `search`, `export`, `import`, `stats`, `due`, `dep`, `done`, `rm`, `move`, `show`, `help` |
| | `--data-dir <dir>` | Data dir (env `CLI_TASKS_HOME`, default `~/cli-tasks`) |
| | `--json` | Machine-readable output (global) |
| | `list` | Filters: `--status`, `--priority`, `--tag`, `--assignee`, `--project` |
| | `add <title>` | Create; `--status` (default `todo`), `--priority` (default `med`), `--desc`, `--due`, `--project`, `--assignee`, `--tags`, `--every` |
| | `edit <id>` | Update fields; `--title`, `--status`, `--priority`, `--desc`, `--due`, `--project`, `--assignee`, `--tags`, `--every` |
| | `search <query>` | Search title/notes/tags |
| | `export [--out f]` / `import <file>` | JSON dump / restore |
| | `stats [--project p]` | Counts per status/priority |
| | `due` | `--within Nd` (default 7), `--overdue` |
| | `dep add/rm <a> <b>` / `dep list <id>` | Dependencies: a depends on b |
| | `done` / `rm` / `move` / `show <id>` | Complete, delete, move status, details |

## Resources

Documentation and project files.

- `Cargo.toml` — crate metadata and dependencies (rusqlite bundled)
- `src/cli/mod.rs` — dispatch and canonical usage text
- `src/application/paths.rs` — data-dir resolution (`--data-dir` > `CLI_TASKS_HOME` > `~/cli-tasks`)

## Development

```bash
git clone https://github.com/wrikka/cli-tasks && cd cli-tasks
cargo check
cargo test
cargo clippy --all-targets
cargo run            # TUI
cargo run -- help    # CLI help
```

| Task | Command |
|---|---|
| Check | `cargo check` |
| Tests | `cargo test` |
| Lint | `cargo clippy --all-targets` |
| Run TUI | `cargo run` |
| Run CLI | `cargo run -- <cmd>` |

## License

MIT — declared in `Cargo.toml` (`license = "MIT"`).
