//! Shared helpers for the `cmd_*` handlers: option parsing, JSON
//! rendering, task lookup and id-list formatting.
//!
//! Everything goes through `TasksUseCase` (`TasksOps` port) — the same
//! store the TUI uses.

use cli_tasks::adapters::tasks::TaskStore;
use cli_tasks::application::tasks::TasksUseCase;
use cli_tasks::domain::{
    priority_label, priority_parse, today, Task, TaskPatch, TaskStatus,
};
use serde_json::{json, Value};

use super::super::Args;

/// Concrete use case type used by all commands.
pub(crate) type UseCase = TasksUseCase<TaskStore>;

/// `--status` opt → `TaskStatus` (usage error when invalid).
pub(crate) fn opt_status(a: &Args) -> Result<Option<TaskStatus>, String> {
    match a.opts.get("status") {
        None => Ok(None),
        Some(s) => TaskStatus::parse(s)
            .map(Some)
            .ok_or_else(|| format!("invalid --status '{s}' (todo|doing|done)")),
    }
}

/// `--priority` opt → level (usage error when invalid).
pub(crate) fn opt_priority(a: &Args) -> Result<Option<u8>, String> {
    match a.opts.get("priority") {
        None => Ok(None),
        Some(p) => priority_parse(p)
            .map(Some)
            .ok_or_else(|| format!("invalid --priority '{p}' (low|med|high|0|1|2)")),
    }
}

/// `--tags a,b` opt → tag list.
pub(crate) fn opt_tags(a: &Args) -> Option<Vec<String>> {
    a.opts.get("tags").or_else(|| a.opts.get("tag")).map(|raw| {
        raw.split(',')
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
            .collect()
    })
}

/// Build a [`TaskPatch`] from `--opts` (edit command).
pub(crate) fn opt_patch(a: &Args) -> Result<TaskPatch, String> {
    Ok(TaskPatch {
        title: a.opts.get("title").cloned(),
        status: opt_status(a)?,
        priority: opt_priority(a)?,
        notes: a.opts.get("desc").cloned(),
        due: a.opts.get("due").cloned(),
        project: a.opts.get("project").cloned(),
        assignee: a.opts.get("assignee").cloned(),
        tags: a.opts.get("tags").map(|raw| {
            raw.split(',')
                .map(|t| t.trim().to_string())
                .filter(|t| !t.is_empty())
                .collect()
        }),
        every: a.opts.get("every").cloned(),
    })
}

/// One task as JSON (shared by list/search/show/edit/due).
pub(crate) fn task_json(t: &Task) -> Value {
    json!({
        "id": t.id,
        "title": t.title,
        "status": t.status.label(),
        "priority": priority_label(t.priority),
        "priority_level": t.priority,
        "notes": t.notes,
        "due": t.due,
        "project": t.project,
        "assignee": t.assignee,
        "tags": t.tags,
        "every": t.every,
    })
}

/// Print tasks as a table or pretty JSON.
pub(crate) fn print_tasks(tasks: &[Task], json_out: bool) {
    if json_out {
        let v: Vec<Value> = tasks.iter().map(task_json).collect();
        println!("{}", serde_json::to_string_pretty(&v).unwrap_or_default());
        return;
    }
    if tasks.is_empty() {
        println!("(no tasks)");
        return;
    }
    let today = today();
    for t in tasks {
        let mut line = format!(
            "#{:<4} {:<6} {:<5} {}",
            t.id,
            t.status.label(),
            priority_label(t.priority),
            t.title
        );
        if !t.project.is_empty() {
            line.push_str(&format!("  [{}]", t.project));
        }
        if !t.assignee.is_empty() {
            line.push_str(&format!("  @{}", t.assignee));
        }
        if !t.tags.is_empty() {
            line.push_str(&format!("  #{}", t.tags.join(" #")));
        }
        if !t.due.is_empty() {
            line.push_str(&format!(
                "  due {}{}",
                t.due,
                if t.overdue(&today) { " (overdue)" } else { "" }
            ));
        }
        if !t.every.is_empty() {
            line.push_str(&format!("  every {}", t.every));
        }
        println!("{line}");
    }
}

/// Case-insensitive equality for optional string filters.
pub(crate) fn eq_opt(want: Option<&String>, have: &str) -> bool {
    match want {
        None => true,
        Some(w) => w.trim().eq_ignore_ascii_case(have.trim()),
    }
}

/// Resolve `<id|title>` arg → task or usage error.
pub(crate) fn find_task(uc: &UseCase, arg: &str) -> Result<Task, String> {
    uc.resolve(arg)
        .ok_or_else(|| format!("task not found: {arg}"))
}

/// Render id list as `#id title` pairs.
pub(crate) fn fmt_ids(uc: &UseCase, ids: &[u64]) -> String {
    if ids.is_empty() {
        return "(none)".into();
    }
    ids.iter()
        .map(|id| match uc.get(*id) {
            Some(t) => format!("#{} {}", t.id, t.title),
            None => format!("#{} (deleted)", id),
        })
        .collect::<Vec<_>>()
        .join(", ")
}

/// Pretty-print a JSON value.
pub(crate) fn print_json(v: &Value) {
    println!("{}", serde_json::to_string_pretty(v).unwrap_or_default());
}
