//! # `cli-tasks`
//!
//! Standalone task-board tool: interactive ratatui TUI (default) plus
//! non-interactive subcommands (`list`/`add`/`done`/`rm`/`move`/`show`).
//! Follows Clean Architecture: `domain` (pure task model) → `application`
//! (use cases + ports) → `adapters` (sqlite/settings stores) →
//! `presentation` (TUI) / `cli` (binary arg parsing).

pub mod adapters;
pub mod application;
pub mod domain;
pub mod presentation;
pub mod shared;
