//! Tasks store — `TasksOps` over the sqlite `tasks.db`.
//!
//! The adapter is intentionally dumb: validation/flow lives in
//! `application::tasks::TasksUseCase`; this type only maps port calls
//! to SQL. When sqlite cannot be opened every call degrades to
//! empty/false (the CLI then reports "store unavailable").

use std::path::Path;

use crate::application::ports::TasksOps;
use crate::domain::{NewTask, Task, TaskPatch, TaskStatus};

use super::sqlite::SqliteDb;

/// Task database handle rooted at a data dir.
#[derive(Debug)]
pub struct TaskStore {
    db: Option<SqliteDb>,
}

impl TaskStore {
    /// Open `<data-dir>/tasks.db` (created on demand).
    #[must_use]
    pub fn load(data_dir: &Path) -> Self {
        Self {
            db: SqliteDb::open(data_dir),
        }
    }

    /// Whether the backing database opened successfully.
    #[must_use]
    pub fn available(&self) -> bool {
        self.db.is_some()
    }
}

impl TasksOps for TaskStore {
    fn list(&self) -> Vec<Task> {
        self.db
            .as_ref()
            .and_then(|d| d.all().ok())
            .unwrap_or_default()
    }

    fn get(&self, id: u64) -> Option<Task> {
        self.db.as_ref()?.get(id).ok().flatten()
    }

    fn add(&mut self, task: &NewTask) -> Option<Task> {
        let db = self.db.as_ref()?;
        let id = db.max_id().ok()? + 1;
        db.insert(id, task).ok()?;
        db.get(id).ok().flatten()
    }

    fn replace_all(&mut self, tasks: &[Task]) -> bool {
        self.db
            .as_ref()
            .and_then(|d| d.replace_all(tasks).ok())
            .is_some()
    }

    fn patch(&mut self, id: u64, patch: &TaskPatch) -> bool {
        self.db
            .as_ref()
            .and_then(|d| d.patch(id, patch).ok())
            .unwrap_or(false)
    }

    fn set_status(&mut self, id: u64, status: TaskStatus) -> bool {
        self.db
            .as_ref()
            .and_then(|d| d.set_status(id, status).ok())
            .unwrap_or(false)
    }

    fn set_priority(&mut self, id: u64, priority: u8) -> bool {
        self.db
            .as_ref()
            .and_then(|d| d.set_priority(id, priority).ok())
            .unwrap_or(false)
    }

    fn set_notes(&mut self, id: u64, notes: &str) -> bool {
        self.db
            .as_ref()
            .and_then(|d| d.set_notes(id, notes).ok())
            .unwrap_or(false)
    }

    fn set_due(&mut self, id: u64, due: &str) -> bool {
        self.db
            .as_ref()
            .and_then(|d| d.set_due(id, due).ok())
            .unwrap_or(false)
    }

    fn rename(&mut self, id: u64, title: &str) -> bool {
        self.db
            .as_ref()
            .and_then(|d| d.rename(id, title).ok())
            .unwrap_or(false)
    }

    fn delete(&mut self, id: u64) -> bool {
        self.db
            .as_ref()
            .and_then(|d| d.delete(id).ok())
            .unwrap_or(false)
    }

    fn max_id(&self) -> u64 {
        self.db.as_ref().and_then(|d| d.max_id().ok()).unwrap_or(0)
    }

    fn add_dep(&mut self, task: u64, dep: u64) -> bool {
        self.db
            .as_ref()
            .and_then(|d| d.add_dep(task, dep).ok())
            .unwrap_or(false)
    }

    fn rm_dep(&mut self, task: u64, dep: u64) -> bool {
        self.db
            .as_ref()
            .and_then(|d| d.rm_dep(task, dep).ok())
            .unwrap_or(false)
    }

    fn deps_of(&self, task: u64) -> Vec<u64> {
        self.db
            .as_ref()
            .and_then(|d| d.deps_of(task).ok())
            .unwrap_or_default()
    }

    fn dependents_of(&self, task: u64) -> Vec<u64> {
        self.db
            .as_ref()
            .and_then(|d| d.dependents_of(task).ok())
            .unwrap_or_default()
    }
}
