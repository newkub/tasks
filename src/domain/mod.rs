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
    /// Optional project/group name (empty = none).
    #[serde(default)]
    pub project: String,
    /// Optional assignee (empty = unassigned).
    #[serde(default)]
    pub assignee: String,
    /// Free-form tags.
    #[serde(default)]
    pub tags: Vec<String>,
    /// Recurrence interval (`daily`/`weekly`/`monthly` or `<n>d`/`<n>w`);
    /// empty = not recurring.
    #[serde(default)]
    pub every: String,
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
    /// Optional project/group name.
    pub project: String,
    /// Optional assignee.
    pub assignee: String,
    /// Free-form tags.
    pub tags: Vec<String>,
    /// Recurrence interval (empty = not recurring).
    pub every: String,
}

/// Partial update for [`crate::application::tasks::TasksUseCase::edit`].
/// `None` = leave unchanged; `Some("")` clears string fields.
#[derive(Debug, Clone, Default)]
pub struct TaskPatch {
    /// New title.
    pub title: Option<String>,
    /// New status.
    pub status: Option<TaskStatus>,
    /// New priority (0–2).
    pub priority: Option<u8>,
    /// New notes/description.
    pub notes: Option<String>,
    /// New due date (`YYYY-MM-DD`, empty clears).
    pub due: Option<String>,
    /// New project (empty clears).
    pub project: Option<String>,
    /// New assignee (empty clears).
    pub assignee: Option<String>,
    /// New tag list (replaces existing).
    pub tags: Option<Vec<String>>,
    /// New recurrence interval (empty clears).
    pub every: Option<String>,
}

impl TaskPatch {
    /// Whether at least one field is set.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.title.is_none()
            && self.status.is_none()
            && self.priority.is_none()
            && self.notes.is_none()
            && self.due.is_none()
            && self.project.is_none()
            && self.assignee.is_none()
            && self.tags.is_none()
            && self.every.is_none()
    }
}

impl Task {
    /// Overdue when `due` is set, in the past (`today` = `YYYY-MM-DD`),
    /// and the task is not done.
    #[must_use]
    pub fn overdue(&self, today: &str) -> bool {
        !self.due.is_empty() && self.status != TaskStatus::Done && self.due.as_str() < today
    }

    /// Whether `tag` (case-insensitive) is in the task's tag list.
    #[must_use]
    pub fn has_tag(&self, tag: &str) -> bool {
        let want = tag.trim().to_lowercase();
        !want.is_empty()
            && self
                .tags
                .iter()
                .any(|t| t.trim().eq_ignore_ascii_case(&want))
    }
}

/// Today's date as `YYYY-MM-DD` (local time).
#[must_use]
pub fn today() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

/// Parse a recurrence interval into days.
///
/// Accepts `daily` (1), `weekly` (7), `monthly` (30), or `<n>d` / `<n>w`
/// / bare `<n>` (days). Returns `None` for anything else.
#[must_use]
pub fn every_days(raw: &str) -> Option<i64> {
    let s = raw.trim().to_lowercase();
    match s.as_str() {
        "daily" | "day" => return Some(1),
        "weekly" | "week" => return Some(7),
        "monthly" | "month" => return Some(30),
        _ => {}
    }
    let (num, mult) = if let Some(n) = s.strip_suffix('d') {
        (n, 1i64)
    } else if let Some(n) = s.strip_suffix('w') {
        (n, 7i64)
    } else {
        (s.as_str(), 1i64)
    };
    let n: i64 = num.trim().parse().ok()?;
    (n > 0).then_some(n * mult)
}

/// Normalize a recurrence string (lowercase, trimmed) or `None` when
/// the interval is not parseable.
#[must_use]
pub fn every_normalize(raw: &str) -> Option<String> {
    every_days(raw).map(|_| raw.trim().to_lowercase())
}

/// Parse `YYYY-MM-DD` into a chrono date (`None` on bad input).
#[must_use]
pub fn parse_date(raw: &str) -> Option<chrono::NaiveDate> {
    chrono::NaiveDate::parse_from_str(raw.trim(), "%Y-%m-%d").ok()
}

/// `date` + `days`, formatted back as `YYYY-MM-DD`.
#[must_use]
pub fn add_days(date: &str, days: i64) -> String {
    parse_date(date)
        .or_else(|| parse_date(&today()))
        .map(|d| (d + chrono::Duration::days(days)).format("%Y-%m-%d").to_string())
        .unwrap_or_default()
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
            project: String::new(),
            assignee: String::new(),
            tags: vec![],
            every: String::new(),
        };
        assert!(t.overdue("2021-01-01"));
        t.status = TaskStatus::Done;
        assert!(!t.overdue("2021-01-01"));
        t.status = TaskStatus::Todo;
        t.due = String::new();
        assert!(!t.overdue("2021-01-01"));
    }

    #[test]
    fn every_interval_parse() {
        assert_eq!(every_days("daily"), Some(1));
        assert_eq!(every_days("weekly"), Some(7));
        assert_eq!(every_days("2w"), Some(14));
        assert_eq!(every_days("3d"), Some(3));
        assert_eq!(every_days("10"), Some(10));
        assert_eq!(every_days("0d"), None);
        assert_eq!(every_days("bogus"), None);
        assert_eq!(every_normalize(" Weekly "), Some("weekly".into()));
    }

    #[test]
    fn add_days_and_tags() {
        assert_eq!(add_days("2026-01-01", 7), "2026-01-08");
        assert_eq!(add_days("bad", 1), today_after(1));
        let mut t = Task {
            id: 1,
            title: "x".into(),
            status: TaskStatus::Todo,
            priority: 1,
            notes: String::new(),
            due: String::new(),
            project: String::new(),
            assignee: String::new(),
            tags: vec!["Work".into(), " urgent ".into()],
            every: String::new(),
        };
        assert!(t.has_tag("work"));
        assert!(t.has_tag("URGENT"));
        assert!(!t.has_tag("home"));
        t.tags.clear();
        assert!(!t.has_tag("work"));
    }

    fn today_after(days: i64) -> String {
        add_days(&today(), days)
    }
}
