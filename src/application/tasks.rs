//! Tasks use case — wraps the `TasksOps` port. Shared by the CLI
//! subcommands and the TUI so both hit the same store.

use crate::domain::{NewTask, Task, TaskStatus};

use super::ports::TasksOps;
use super::validate;

/// Tasks operations facade.
pub struct TasksUseCase<A: TasksOps> {
    adapter: A,
}

impl<A: TasksOps> TasksUseCase<A> {
    /// Wrap an adapter.
    pub fn new(adapter: A) -> Self {
        Self { adapter }
    }

    /// All tasks ordered by id.
    pub fn list(&self) -> Vec<Task> {
        self.adapter.list()
    }

    /// Tasks filtered by status (`None` = all).
    #[must_use]
    pub fn list_status(&self, status: Option<TaskStatus>) -> Vec<Task> {
        self.adapter
            .list()
            .into_iter()
            .filter(|t| status.map_or(true, |s| t.status == s))
            .collect()
    }

    /// One task by id.
    pub fn get(&self, id: u64) -> Option<Task> {
        self.adapter.get(id)
    }

    /// Resolve a CLI arg to a task: numeric id first, then exact
    /// (case-insensitive) title match.
    #[must_use]
    pub fn resolve(&self, arg: &str) -> Option<Task> {
        if let Ok(id) = arg.trim().parse::<u64>() {
            if let Some(t) = self.adapter.get(id) {
                return Some(t);
            }
        }
        let want = arg.trim().to_lowercase();
        self.adapter
            .list()
            .into_iter()
            .find(|t| t.title.to_lowercase() == want)
    }

    /// Create a task. Validates the title; status/priority are clamped
    /// to valid ranges by the caller-facing parse helpers.
    pub fn add(
        &mut self,
        title: &str,
        status: TaskStatus,
        priority: u8,
        notes: &str,
        due: &str,
    ) -> Result<Task, String> {
        let title = validate::title(title)?;
        let due = validate::due(due)?;
        let task = NewTask {
            title,
            status,
            priority: priority.min(2),
            notes: notes.trim().to_string(),
            due,
        };
        self.adapter
            .add(&task)
            .ok_or_else(|| "store unavailable".to_string())
    }

    /// Mark a task done.
    pub fn done(&mut self, id: u64) -> bool {
        self.adapter.set_status(id, TaskStatus::Done)
    }

    /// Move a task to `status`.
    pub fn move_to(&mut self, id: u64, status: TaskStatus) -> bool {
        self.adapter.set_status(id, status)
    }

    /// Cycle a task's status (TUI `x`).
    pub fn cycle_status(&mut self, id: u64) -> bool {
        let Some(t) = self.adapter.get(id) else {
            return false;
        };
        self.adapter.set_status(id, t.status.next())
    }

    /// Cycle a task's priority 0→1→2→0 (TUI `p`).
    pub fn cycle_priority(&mut self, id: u64) -> bool {
        let Some(t) = self.adapter.get(id) else {
            return false;
        };
        self.adapter.set_priority(id, (t.priority + 1) % 3)
    }

    /// Rename a task's title (validated).
    pub fn rename(&mut self, id: u64, title: &str) -> Result<bool, String> {
        let title = validate::title(title)?;
        Ok(self.adapter.rename(id, &title))
    }

    /// Set notes/description.
    pub fn set_notes(&mut self, id: u64, notes: &str) -> bool {
        self.adapter.set_notes(id, notes)
    }

    /// Set due date (`YYYY-MM-DD`; empty clears).
    pub fn set_due(&mut self, id: u64, due: &str) -> Result<bool, String> {
        let due = validate::due(due)?;
        Ok(self.adapter.set_due(id, &due))
    }

    /// Delete a task.
    pub fn delete(&mut self, id: u64) -> bool {
        self.adapter.delete(id)
    }

    /// Refresh helper for the TUI: re-read all tasks.
    pub fn reload(&self) -> Vec<Task> {
        self.adapter.list()
    }
}
