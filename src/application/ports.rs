//! Port traits — the boundary between application logic and adapters.

use crate::domain::{NewTask, Task, TaskPatch, TaskStatus};

/// Tasks backend port — persistent task store.
pub trait TasksOps {
    /// All tasks, ordered by id.
    fn list(&self) -> Vec<Task>;
    /// One task by id.
    fn get(&self, id: u64) -> Option<Task>;
    /// Insert a task; returns the stored task with its assigned id.
    fn add(&mut self, task: &NewTask) -> Option<Task>;
    /// Replace the whole store with `tasks` (import/restore).
    fn replace_all(&mut self, tasks: &[Task]) -> bool;
    /// Apply a partial update to one task.
    fn patch(&mut self, id: u64, patch: &TaskPatch) -> bool;
    /// Set a task's status.
    fn set_status(&mut self, id: u64, status: TaskStatus) -> bool;
    /// Set a task's priority (0–2).
    fn set_priority(&mut self, id: u64, priority: u8) -> bool;
    /// Set a task's notes/description.
    fn set_notes(&mut self, id: u64, notes: &str) -> bool;
    /// Set a task's due date (`YYYY-MM-DD`, empty clears).
    fn set_due(&mut self, id: u64, due: &str) -> bool;
    /// Rename a task's title.
    fn rename(&mut self, id: u64, title: &str) -> bool;
    /// Delete a task.
    fn delete(&mut self, id: u64) -> bool;
    /// Highest assigned id (0 when empty).
    fn max_id(&self) -> u64;

    // -- dependencies -------------------------------------------------

    /// Record that `task` depends on `dep`.
    fn add_dep(&mut self, task: u64, dep: u64) -> bool;
    /// Remove a dependency edge.
    fn rm_dep(&mut self, task: u64, dep: u64) -> bool;
    /// Ids of tasks `task` depends on.
    fn deps_of(&self, task: u64) -> Vec<u64>;
    /// Ids of tasks that depend on `task`.
    fn dependents_of(&self, task: u64) -> Vec<u64>;
}

/// Settings backend port — key/value config under the data dir.
pub trait SettingsOps {
    /// Current value for `key` (falls back to `default`).
    fn get(&self, key: &str, default: &str) -> String;
    /// Persist `value` for `key`.
    fn set(&mut self, key: &str, value: &str);
}
