//! `cmd_*` handlers for the non-interactive subcommands.
//!
//! Everything goes through `TasksUseCase` (`TasksOps` port) — same store
//! as the TUI. `Args`/`TasksUseCase`/`TaskStore` are imported from the
//! parent `cli` module scope.

use cli_tasks::adapters::tasks::TaskStore;
use cli_tasks::application::tasks::TasksUseCase;
use cli_tasks::domain::{priority_label, priority_parse, Task, TaskStatus};
use serde_json::{json, Value};

use super::Args;

/// `--status` opt → `TaskStatus` (usage error when invalid).
fn opt_status(a: &Args) -> Result<Option<TaskStatus>, String> {
    match a.opts.get("status") {
        None => Ok(None),
        Some(s) => TaskStatus::parse(s)
            .map(Some)
            .ok_or_else(|| format!("invalid --status '{s}' (todo|doing|done)")),
    }
}

fn task_json(t: &Task) -> Value {
    json!({
        "id": t.id,
        "title": t.title,
        "status": t.status.label(),
        "priority": priority_label(t.priority),
        "priority_level": t.priority,
        "notes": t.notes,
        "due": t.due,
    })
}

pub(super) fn cmd_list(uc: &TasksUseCase<TaskStore>, a: &Args) -> Result<(), String> {
    let tasks = uc.list_status(opt_status(a)?);
    if a.json {
        let v: Vec<Value> = tasks.iter().map(task_json).collect();
        println!("{}", serde_json::to_string_pretty(&v).unwrap_or_default());
        return Ok(());
    }
    if tasks.is_empty() {
        println!("(no tasks)");
        return Ok(());
    }
    let today = cli_tasks::domain::today();
    for t in &tasks {
        let due = if t.due.is_empty() {
            String::new()
        } else {
            format!(
                "  due {}{}",
                t.due,
                if t.overdue(&today) { " (overdue)" } else { "" }
            )
        };
        println!(
            "#{:<4} {:<6} {:<5} {}{}",
            t.id,
            t.status.label(),
            priority_label(t.priority),
            t.title,
            due
        );
    }
    Ok(())
}

pub(super) fn cmd_add(uc: &mut TasksUseCase<TaskStore>, title: &str, a: &Args) -> Result<(), String> {
    let status = opt_status(a)?.unwrap_or(TaskStatus::Todo);
    let priority = match a.opts.get("priority") {
        None => 1,
        Some(p) => priority_parse(p)
            .ok_or_else(|| format!("invalid --priority '{p}' (low|med|high|0|1|2)"))?,
    };
    let notes = a.opts.get("desc").cloned().unwrap_or_default();
    let due = a.opts.get("due").cloned().unwrap_or_default();
    let task = uc
        .add(title, status, priority, &notes, &due)
        .map_err(|e| format!("add failed: {e}"))?;
    if a.json {
        println!("{}", task_json(&task));
    } else {
        println!("added #{} {}", task.id, task.title);
    }
    Ok(())
}

/// Resolve `<id|title>` arg → task or usage error.
fn find_task(uc: &TasksUseCase<TaskStore>, arg: &str) -> Result<Task, String> {
    uc.resolve(arg)
        .ok_or_else(|| format!("task not found: {arg}"))
}

pub(super) fn cmd_done(uc: &mut TasksUseCase<TaskStore>, arg: &str, json: bool) -> Result<(), String> {
    let t = find_task(uc, arg)?;
    uc.done(t.id);
    if json {
        println!("{}", json!({"id": t.id, "status": "done"}));
    } else {
        println!("done #{} {}", t.id, t.title);
    }
    Ok(())
}

pub(super) fn cmd_rm(uc: &mut TasksUseCase<TaskStore>, arg: &str, json: bool) -> Result<(), String> {
    let t = find_task(uc, arg)?;
    uc.delete(t.id);
    if json {
        println!("{}", json!({"deleted": t.id}));
    } else {
        println!("deleted #{} {}", t.id, t.title);
    }
    Ok(())
}

pub(super) fn cmd_move(
    uc: &mut TasksUseCase<TaskStore>,
    arg: &str,
    status: &str,
    json: bool,
) -> Result<(), String> {
    let t = find_task(uc, arg)?;
    let st = TaskStatus::parse(status)
        .ok_or_else(|| format!("invalid status '{status}' (todo|doing|done)"))?;
    uc.move_to(t.id, st);
    if json {
        println!("{}", json!({"id": t.id, "status": st.label()}));
    } else {
        println!("#{} {} → {}", t.id, t.title, st.label());
    }
    Ok(())
}

pub(super) fn cmd_show(uc: &TasksUseCase<TaskStore>, arg: &str, json: bool) -> Result<(), String> {
    let t = find_task(uc, arg)?;
    if json {
        println!(
            "{}",
            serde_json::to_string_pretty(&task_json(&t)).unwrap_or_default()
        );
        return Ok(());
    }
    let today = cli_tasks::domain::today();
    println!("#{} {}", t.id, t.title);
    println!("  status:   {}", t.status.label());
    println!("  priority: {}", priority_label(t.priority));
    if !t.due.is_empty() {
        println!(
            "  due:      {}{}",
            t.due,
            if t.overdue(&today) { " (overdue)" } else { "" }
        );
    }
    if !t.notes.is_empty() {
        println!("  notes:    {}", t.notes);
    }
    Ok(())
}
