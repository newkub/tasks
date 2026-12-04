//! Domain layer — pure task model + helpers. No I/O, no framework deps.

use serde::{Deserialize, Serialize};

/// Task lifecycle status.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TaskStatus {
    /// Not started.
    #[default]
    Todo,
    /// In progress.
    Doing,
    /// Done.
    Done,
}

impl TaskStatus {
    /// All statuses in board order.
    pub const ALL: [Self; 3] = [Self::Todo, Self::Doing, Self::Done];

    /// Next status in the cycle.
    #[must_use]
    pub fn next(self) -> Self {
        match self {
            Self::Todo => Self::Doing,
            Self::Doing => Self::Done,
            Self::Done => Self::Todo,
        }
    }

    /// Status one column left/right (`dir` = -1/+1), clamped.
    #[must_use]
    pub fn shifted(self, dir: i32) -> Self {
        let cur = match self {
            Self::Todo => 0,
            Self::Doing => 1,
            Self::Done => 2,
        };
        match (cur + dir).clamp(0, 2) {
            0 => Self::Todo,
            1 => Self::Doing,
            _ => Self::Done,
        }
    }

    /// Lowercase label used on disk and in `--status` args.
    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Self::Todo => "todo",
            Self::Doing => "doing",
            Self::Done => "done",
        }
    }

    /// Parse a status label (accepts `todo`/`doing`/`done`).
    #[must_use]
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_lowercase().as_str() {
            "todo" | "to-do" | "open" => Some(Self::Todo),
            "doing" | "in-progress" | "in_progress" | "progress" => Some(Self::Doing),
            "done" | "complete" | "completed" | "closed" => Some(Self::Done),
            _ => None,
        }
    }
}

/// Priority levels: `0` = low, `1` = medium, `2` = high.
pub const PRIORITY_LOW: u8 = 0;
/// Medium priority.
pub const PRIORITY_MED: u8 = 1;
/// High priority.
pub const PRIORITY_HIGH: u8 = 2;

/// Human label for a priority value.
#[must_use]
pub fn priority_label(priority: u8) -> &'static str {
    match priority {
        PRIORITY_LOW => "low",
        PRIORITY_HIGH => "high",
        _ => "med",
    }
}

/// Parse a priority (`0`/`1`/`2` or `low`/`med`/`medium`/`high`).
#[must_use]
pub fn priority_parse(raw: &str) -> Option<u8> {
    match raw.trim().to_lowercase().as_str() {
        "0" | "low" | "l" => Some(PRIORITY_LOW),
        "1" | "med" | "medium" | "m" => Some(PRIORITY_MED),
        "2" | "high" | "h" => Some(PRIORITY_HIGH),
        _ => None,
    }
}

/// One task.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Task {
    /// Stable id.
    pub id: u64,
    /// Task title.
    pub title: String,
    /// Lifecycle status.
    pub status: TaskStatus,
    /// Priority 0–2 (see [`priority_label`]).
    #[serde(default = "default_priority")]
    pub priority: u8,
    /// Optional notes/description.
    #[serde(default)]
    pub notes: String,
    /// Due date `YYYY-MM-DD` (empty = none).
    #[serde(default)]
    pub due: String,
}

fn default_priority() -> u8 {
    PRIORITY_MED
}

/// Fields needed to create a task (id assigned by the store).
#[derive(Debug, Clone, Default)]
pub struct NewTask {
    /// Task title.
    pub title: String,
    /// Lifecycle status.
    pub status: TaskStatus,
    /// Priority 0–2.
    pub priority: u8,
    /// Optional notes.
    pub notes: String,
    /// Due date `YYYY-MM-DD`.
    pub due: String,
}

impl Task {
    /// Overdue when `due` is set, in the past (`today` = `YYYY-MM-DD`),
    /// and the task is not done.
    #[must_use]
    pub fn overdue(&self, today: &str) -> bool {
        !self.due.is_empty() && self.status != TaskStatus::Done && self.due.as_str() < today
    }
}

/// Today's date as `YYYY-MM-DD` (local time).
#[must_use]
pub fn today() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_cycle_and_parse() {
        assert_eq!(TaskStatus::Todo.next(), TaskStatus::Doing);
        assert_eq!(TaskStatus::Done.next(), TaskStatus::Todo);
        assert_eq!(TaskStatus::Doing.shifted(-1), TaskStatus::Todo);
        assert_eq!(TaskStatus::Todo.shifted(-1), TaskStatus::Todo);
        assert_eq!(TaskStatus::parse("DONE"), Some(TaskStatus::Done));
        assert_eq!(TaskStatus::parse("bogus"), None);
        assert_eq!(TaskStatus::Todo.label(), "todo");
    }

    #[test]
    fn priority_parse_and_label() {
        assert_eq!(priority_parse("high"), Some(2));
        assert_eq!(priority_parse("0"), Some(0));
        assert_eq!(priority_parse("bogus"), None);
        assert_eq!(priority_label(2), "high");
        assert_eq!(priority_label(1), "med");
        assert_eq!(priority_label(9), "med");
    }

    #[test]
    fn overdue_rules() {
        let mut t = Task {
            id: 1,
            title: "x".into(),
            status: TaskStatus::Todo,
            priority: 1,
            notes: String::new(),
            due: "2020-01-01".into(),
        };
        assert!(t.overdue("2021-01-01"));
        t.status = TaskStatus::Done;
        assert!(!t.overdue("2021-01-01"));
        t.status = TaskStatus::Todo;
        t.due = String::new();
        assert!(!t.overdue("2021-01-01"));
    }
}
