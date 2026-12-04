//! Data-dir resolution — single source for where cli-tasks stores state.
//!
//! Priority: explicit `--data-dir` > `CLI_TASKS_HOME` env > `~/cli-tasks`.
//! The database lives at `<data-dir>/tasks.db`, settings at
//! `<data-dir>/settings.json`.

use std::path::{Path, PathBuf};

/// Resolve the data dir. `flag` is the `--data-dir` CLI value (if any).
#[must_use]
pub fn data_dir(flag: Option<&Path>) -> PathBuf {
    if let Some(d) = flag {
        if !d.as_os_str().is_empty() {
            return d.to_path_buf();
        }
    }
    if let Ok(d) = std::env::var("CLI_TASKS_HOME") {
        if !d.trim().is_empty() {
            return PathBuf::from(d);
        }
    }
    home_dir().join("cli-tasks")
}

/// `$HOME` on unix, `%USERPROFILE%` on Windows, `.` as last resort.
#[must_use]
pub fn home_dir() -> PathBuf {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

/// `<data>/tasks.db` — sqlite task store.
#[must_use]
pub fn tasks_db_path(data: &Path) -> PathBuf {
    data.join("tasks.db")
}

/// `<data>/settings.json`.
#[must_use]
pub fn settings_path(data: &Path) -> PathBuf {
    data.join("settings.json")
}
