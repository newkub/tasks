//! Board commands — `list`, `add`, `edit`, `search`, `done`, `rm`,
//! `move`, `show`. All mutate/read via `TasksUseCase`.

use cli_tasks::domain::{priority_label, today, NewTask, Task, TaskStatus};
use serde_json::json;

use super::super::Args;
use super::common::*;

pub(crate) fn cmd_list(uc: &UseCase, a: &Args) -> Result<(), String> {
    let status = opt_status(a)?;
    let priority = opt_priority(a)?;
    let tag = a.opts.get("tag");
    let assignee = a.opts.get("assignee");
    let project = a.opts.get("project");
    let tasks: Vec<Task> = uc
        .list()
        .into_iter()
        .filter(|t| status.map_or(true, |s| t.status == s))
        .filter(|t| priority.map_or(true, |p| t.priority == p))
        .filter(|t| tag.map_or(true, |g| t.has_tag(g)))
        .filter(|t| eq_opt(assignee, &t.assignee))
        .filter(|t| eq_opt(project, &t.project))
        .collect();
    print_tasks(&tasks, a.json);
    Ok(())
}

pub(crate) fn cmd_add(uc: &mut UseCase, title: &str, a: &Args) -> Result<(), String> {
    let status = opt_status(a)?.unwrap_or(TaskStatus::Todo);
    let priority = opt_priority(a)?.unwrap_or(1);
    let task = NewTask {
        title: title.to_string(),
        status,
        priority,
        notes: a.opts.get("desc").cloned().unwrap_or_default(),
        due: a.opts.get("due").cloned().unwrap_or_default(),
        project: a.opts.get("project").cloned().unwrap_or_default(),
        assignee: a.opts.get("assignee").cloned().unwrap_or_default(),
        tags: opt_tags(a).unwrap_or_default(),
        every: a.opts.get("every").cloned().unwrap_or_default(),
    };
    let task = uc.add_full(&task).map_err(|e| format!("add failed: {e}"))?;
    if a.json {
        print_json(&task_json(&task));
    } else {
        println!("added #{} {}", task.id, task.title);
    }
    Ok(())
}

pub(crate) fn cmd_edit(uc: &mut UseCase, arg: &str, a: &Args) -> Result<(), String> {
    let t = find_task(uc, arg)?;
    let patch = opt_patch(a)?;
    let ok = uc.edit(t.id, patch).map_err(|e| format!("edit failed: {e}"))?;
    if !ok {
        return Err(format!("task #{} not found", t.id));
    }
    let updated = uc.get(t.id).unwrap_or(t);
    if a.json {
        print_json(&task_json(&updated));
    } else {
        println!("updated #{} {}", updated.id, updated.title);
    }
    Ok(())
}

pub(crate) fn cmd_search(uc: &UseCase, query: &str, json_out: bool) -> Result<(), String> {
    let tasks = uc.search(query);
    print_tasks(&tasks, json_out);
    Ok(())
}

pub(crate) fn cmd_done(uc: &mut UseCase, arg: &str, json: bool) -> Result<(), String> {
    let t = find_task(uc, arg)?;
    uc.done(t.id);
    if json {
        println!("{}", json!({"id": t.id, "status": "done"}));
    } else {
        println!("done #{} {}", t.id, t.title);
    }
    Ok(())
}

pub(crate) fn cmd_rm(uc: &mut UseCase, arg: &str, json: bool) -> Result<(), String> {
    let t = find_task(uc, arg)?;
    uc.delete(t.id);
    if json {
        println!("{}", json!({"deleted": t.id}));
    } else {
        println!("deleted #{} {}", t.id, t.title);
    }
    Ok(())
}

pub(crate) fn cmd_move(
    uc: &mut UseCase,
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

pub(crate) fn cmd_show(uc: &UseCase, arg: &str, json: bool) -> Result<(), String> {
    let t = find_task(uc, arg)?;
    if json {
        let mut j = task_json(&t);
        j["depends_on"] = json!(uc.deps_of(t.id));
        j["depended_on_by"] = json!(uc.dependents_of(t.id));
        print_json(&j);
        return Ok(());
    }
    let today = today();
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
    if !t.project.is_empty() {
        println!("  project:  {}", t.project);
    }
    if !t.assignee.is_empty() {
        println!("  assignee: {}", t.assignee);
    }
    if !t.tags.is_empty() {
        println!("  tags:     {}", t.tags.join(", "));
    }
    if !t.every.is_empty() {
        println!("  every:    {}", t.every);
    }
    let deps = uc.deps_of(t.id);
    let dependents = uc.dependents_of(t.id);
    if !deps.is_empty() {
        println!("  depends on: {}", fmt_ids(uc, &deps));
    }
    if !dependents.is_empty() {
        println!("  depended on by: {}", fmt_ids(uc, &dependents));
    }
    if !t.notes.is_empty() {
        println!("  notes:    {}", t.notes);
    }
    Ok(())
}
