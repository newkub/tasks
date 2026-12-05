//! Tasks use case — wraps the `TasksOps` port. Shared by the CLI
//! subcommands and the TUI so both hit the same store.

use crate::domain::{
    add_days, every_days, every_normalize, NewTask, Task, TaskPatch, TaskStatus,
};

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
        self.add_full(&NewTask {
            title: title.to_string(),
            status,
            priority,
            notes: notes.to_string(),
            due: due.to_string(),
            ..NewTask::default()
        })
    }

    /// Create a task from a full [`NewTask`] (validates + normalizes
    /// every field, including recurrence).
    pub fn add_full(&mut self, task: &NewTask) -> Result<Task, String> {
        let mut t = task.clone();
        t.title = validate::title(&t.title)?;
        t.notes = validate::notes(&t.notes)?;
        t.due = validate::due(&t.due)?;
        t.priority = t.priority.min(2);
        t.every = normalize_every(&t.every)?;
        self.adapter
            .add(&t)
            .ok_or_else(|| "store unavailable".to_string())
    }

    /// Case-insensitive substring search over title, notes and tags.
    #[must_use]
    pub fn search(&self, query: &str) -> Vec<Task> {
        let q = query.trim().to_lowercase();
        if q.is_empty() {
            return Vec::new();
        }
        self.adapter
            .list()
            .into_iter()
            .filter(|t| {
                t.title.to_lowercase().contains(&q)
                    || t.notes.to_lowercase().contains(&q)
                    || t.tags.iter().any(|tag| tag.to_lowercase().contains(&q))
            })
            .collect()
    }

    /// Apply a validated partial update (`edit` command / TUI).
    pub fn edit(&mut self, id: u64, patch: TaskPatch) -> Result<bool, String> {
        if patch.is_empty() {
            return Err("nothing to update — pass at least one field".into());
        }
        let mut p = patch;
        if let Some(t) = p.title.take() {
            p.title = Some(validate::title(&t)?);
        }
        if let Some(n) = p.notes.take() {
            p.notes = Some(validate::notes(&n)?);
        }
        if let Some(d) = p.due.take() {
            p.due = Some(validate::due(&d)?);
        }
        if let Some(e) = p.every.take() {
            p.every = Some(normalize_every(&e)?);
        }
        Ok(self.adapter.patch(id, &p))
    }

    /// Mark a task done. Recurring tasks (`every` set) spawn the next
    /// occurrence with `due` advanced by the interval.
    pub fn done(&mut self, id: u64) -> bool {
        if !self.adapter.set_status(id, TaskStatus::Done) {
            return false;
        }
        self.spawn_next(id);
        true
    }

    /// Move a task to `status` (spawns recurrence when landing on done).
    pub fn move_to(&mut self, id: u64, status: TaskStatus) -> bool {
        if !self.adapter.set_status(id, status) {
            return false;
        }
        if status == TaskStatus::Done {
            self.spawn_next(id);
        }
        true
    }

    /// If task `id` is recurring, create its next occurrence.
    fn spawn_next(&mut self, id: u64) {
        let Some(t) = self.adapter.get(id) else {
            return;
        };
        let Some(days) = every_days(&t.every) else {
            return;
        };
        let base = if t.due.is_empty() {
            crate::domain::today()
        } else {
            t.due.clone()
        };
        let _ = self.add_full(&NewTask {
            title: t.title.clone(),
            status: TaskStatus::Todo,
            priority: t.priority,
            notes: t.notes.clone(),
            due: add_days(&base, days),
            project: t.project.clone(),
            assignee: t.assignee.clone(),
            tags: t.tags.clone(),
            every: t.every.clone(),
        });
    }

    /// Cycle a task's status (TUI `x`).
    pub fn cycle_status(&mut self, id: u64) -> bool {
        let Some(t) = self.adapter.get(id) else {
            return false;
        };
        let next = t.status.next();
        if !self.adapter.set_status(id, next) {
            return false;
        }
        if next == TaskStatus::Done {
            self.spawn_next(id);
        }
        true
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

    /// Delete a task (and its dependency edges).
    pub fn delete(&mut self, id: u64) -> bool {
        self.adapter.delete(id)
    }

    /// Replace the whole store (import/restore).
    pub fn replace_all(&mut self, tasks: &[Task]) -> bool {
        self.adapter.replace_all(tasks)
    }

    // -- dependencies -------------------------------------------------

    /// Record `task` depends on `dep` (both must exist, no self-edge).
    pub fn dep_add(&mut self, task: u64, dep: u64) -> Result<bool, String> {
        if task == dep {
            return Err("a task cannot depend on itself".into());
        }
        if self.adapter.get(task).is_none() {
            return Err(format!("task not found: #{task}"));
        }
        if self.adapter.get(dep).is_none() {
            return Err(format!("task not found: #{dep}"));
        }
        Ok(self.adapter.add_dep(task, dep))
    }

    /// Remove a dependency edge.
    pub fn dep_rm(&mut self, task: u64, dep: u64) -> bool {
        self.adapter.rm_dep(task, dep)
    }

    /// Ids `task` depends on.
    #[must_use]
    pub fn deps_of(&self, task: u64) -> Vec<u64> {
        self.adapter.deps_of(task)
    }

    /// Ids that depend on `task`.
    #[must_use]
    pub fn dependents_of(&self, task: u64) -> Vec<u64> {
        self.adapter.dependents_of(task)
    }

    /// Refresh helper for the TUI: re-read all tasks.
    pub fn reload(&self) -> Vec<Task> {
        self.adapter.list()
    }
}

/// Validate + normalize a recurrence interval (empty clears).
fn normalize_every(raw: &str) -> Result<String, String> {
    let t = raw.trim();
    if t.is_empty() {
        return Ok(String::new());
    }
    every_normalize(t).ok_or_else(|| {
        format!("invalid --every '{t}' (daily|weekly|monthly|<n>d|<n>w)")
    })
}
