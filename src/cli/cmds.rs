//! `cmd_*` handlers for the non-interactive subcommands.
//!
//! Everything goes through `TasksUseCase` (`TasksOps` port) — same store
//! as the TUI. `Args`/`TasksUseCase`/`TaskStore` are imported from the
//! parent `cli` module scope.

use std::collections::BTreeMap;

use cli_tasks::adapters::tasks::TaskStore;
use cli_tasks::application::tasks::TasksUseCase;
use cli_tasks::domain::{
    parse_date, priority_label, priority_parse, today, NewTask, Task, TaskPatch, TaskStatus,
};
use serde_json::{json, Value};

use super::Args;

type UseCase = TasksUseCase<TaskStore>;

/// `--status` opt → `TaskStatus` (usage error when invalid).
fn opt_status(a: &Args) -> Result<Option<TaskStatus>, String> {
    match a.opts.get("status") {
        None => Ok(None),
        Some(s) => TaskStatus::parse(s)
            .map(Some)
            .ok_or_else(|| format!("invalid --status '{s}' (todo|doing|done)")),
    }
}

/// `--priority` opt → level (usage error when invalid).
fn opt_priority(a: &Args) -> Result<Option<u8>, String> {
    match a.opts.get("priority") {
        None => Ok(None),
        Some(p) => priority_parse(p)
            .map(Some)
            .ok_or_else(|| format!("invalid --priority '{p}' (low|med|high|0|1|2)")),
    }
}

/// `--tags a,b` opt → tag list.
fn opt_tags(a: &Args) -> Option<Vec<String>> {
    a.opts.get("tags").or_else(|| a.opts.get("tag")).map(|raw| {
        raw.split(',')
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
            .collect()
    })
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
        "project": t.project,
        "assignee": t.assignee,
        "tags": t.tags,
        "every": t.every,
    })
}

fn print_tasks(tasks: &[Task], json_out: bool) {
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
fn eq_opt(want: Option<&String>, have: &str) -> bool {
    match want {
        None => true,
        Some(w) => w.trim().eq_ignore_ascii_case(have.trim()),
    }
}

pub(super) fn cmd_list(uc: &UseCase, a: &Args) -> Result<(), String> {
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

pub(super) fn cmd_add(uc: &mut UseCase, title: &str, a: &Args) -> Result<(), String> {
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
        println!("{}", task_json(&task));
    } else {
        println!("added #{} {}", task.id, task.title);
    }
    Ok(())
}

/// Build a validated [`TaskPatch`] from `--opts` (edit command).
fn opt_patch(a: &Args) -> Result<TaskPatch, String> {
    let tags = match a.opts.get("tags") {
        None => None,
        Some(raw) => Some(
            raw.split(',')
                .map(|t| t.trim().to_string())
                .filter(|t| !t.is_empty())
                .collect::<Vec<_>>(),
        ),
    };
    Ok(TaskPatch {
        title: a.opts.get("title").cloned(),
        status: opt_status(a)?,
        priority: opt_priority(a)?,
        notes: a.opts.get("desc").cloned(),
        due: a.opts.get("due").cloned(),
        project: a.opts.get("project").cloned(),
        assignee: a.opts.get("assignee").cloned(),
        tags,
        every: a.opts.get("every").cloned(),
    })
}

pub(super) fn cmd_edit(uc: &mut UseCase, arg: &str, a: &Args) -> Result<(), String> {
    let t = find_task(uc, arg)?;
    let patch = opt_patch(a)?;
    let ok = uc.edit(t.id, patch).map_err(|e| format!("edit failed: {e}"))?;
    if !ok {
        return Err(format!("task #{} not found", t.id));
    }
    let updated = uc.get(t.id).unwrap_or(t);
    if a.json {
        println!("{}", serde_json::to_string_pretty(&task_json(&updated)).unwrap_or_default());
    } else {
        println!("updated #{} {}", updated.id, updated.title);
    }
    Ok(())
}

pub(super) fn cmd_search(uc: &UseCase, query: &str, json_out: bool) -> Result<(), String> {
    let tasks = uc.search(query);
    print_tasks(&tasks, json_out);
    Ok(())
}

pub(super) fn cmd_export(uc: &UseCase, a: &Args) -> Result<(), String> {
    let tasks = uc.list();
    let body = serde_json::to_string_pretty(&tasks).unwrap_or_else(|_| "[]".into());
    match a.opts.get("out") {
        Some(path) => {
            std::fs::write(path, &body).map_err(|e| format!("export failed: {e}"))?;
            if a.json {
                println!("{}", json!({"exported": tasks.len(), "file": path}));
            } else {
                println!("exported {} tasks → {}", tasks.len(), path);
            }
        }
        None => println!("{body}"),
    }
    Ok(())
}

pub(super) fn cmd_import(uc: &mut UseCase, file: &str, json_out: bool) -> Result<(), String> {
    let body = std::fs::read_to_string(file).map_err(|e| format!("import failed: {e}"))?;
    let tasks: Vec<Task> =
        serde_json::from_str(&body).map_err(|e| format!("invalid export JSON: {e}"))?;
    if !uc.replace_all(&tasks) {
        return Err("store unavailable".into());
    }
    if json_out {
        println!("{}", json!({"imported": tasks.len()}));
    } else {
        println!("imported {} tasks", tasks.len());
    }
    Ok(())
}

pub(super) fn cmd_stats(uc: &UseCase, a: &Args) -> Result<(), String> {
    let project = a.opts.get("project");
    let all = uc.list();
    let tasks: Vec<&Task> = all
        .iter()
        .filter(|t| eq_opt(project, &t.project))
        .collect();
    let mut by_status = BTreeMap::new();
    let mut by_priority: BTreeMap<&str, usize> = BTreeMap::new();
    for t in &tasks {
        *by_status.entry(t.status.label()).or_insert(0usize) += 1;
        *by_priority.entry(priority_label(t.priority)).or_insert(0) += 1;
    }
    if a.json {
        println!(
            "{}",
            serde_json::to_string_pretty(&json!({
                "total": tasks.len(),
                "project": project.cloned().unwrap_or_default(),
                "by_status": by_status,
                "by_priority": by_priority,
            }))
            .unwrap_or_default()
        );
        return Ok(());
    }
    println!("total: {}", tasks.len());
    for s in TaskStatus::ALL {
        println!("  {:<6} {}", s.label(), by_status.get(s.label()).copied().unwrap_or(0));
    }
    for p in ["low", "med", "high"] {
        println!("  {:<6} {}", p, by_priority.get(p).copied().unwrap_or(0));
    }
    Ok(())
}

pub(super) fn cmd_due(uc: &UseCase, a: &Args) -> Result<(), String> {
    let within: i64 = match a.opts.get("within") {
        None => 7,
        Some(w) => w
            .trim_end_matches('d')
            .trim_end_matches('D')
            .parse()
            .map_err(|_| format!("invalid --within '{w}' (e.g. 3d or 3)"))?,
    };
    if within < 0 {
        return Err("--within must be >= 0".into());
    }
    let today = today();
    let mut rows: Vec<(i64, Task)> = uc
        .list()
        .into_iter()
        .filter(|t| !t.due.is_empty() && t.status != TaskStatus::Done)
        .filter_map(|t| {
            let days = parse_date(&t.due)
                .and_then(|d| parse_date(&today).map(|td| (d - td).num_days()))?;
            let overdue = days < 0;
            if (a.overdue && overdue) || (!a.overdue && (overdue || days <= within)) {
                Some((days, t))
            } else {
                None
            }
        })
        .collect();
    rows.sort_by_key(|(d, t)| (*d, t.id));
    if a.json {
        let v: Vec<Value> = rows
            .iter()
            .map(|(d, t)| {
                let mut j = task_json(t);
                j["days_until_due"] = json!(d);
                j
            })
            .collect();
        println!("{}", serde_json::to_string_pretty(&v).unwrap_or_default());
        return Ok(());
    }
    if rows.is_empty() {
        println!("(nothing due)");
        return Ok(());
    }
    for (days, t) in &rows {
        let when = if *days < 0 {
            format!("{}d overdue", -*days)
        } else if *days == 0 {
            "today".into()
        } else {
            format!("in {}d", days)
        };
        println!("#{:<4} {:<6} {:<5} {}  due {} ({})", t.id, t.status.label(), priority_label(t.priority), t.title, t.due, when);
    }
    Ok(())
}

/// `dep add|rm|list <a> [<b>]` — task dependencies.
pub(super) fn cmd_dep(uc: &mut UseCase, rest: &[String], json_out: bool) -> Result<(), String> {
    let (sub, args) = rest.split_first().ok_or(
        "usage: cli-tasks dep add|rm <a> <b> | dep list <id|title>",
    )?;
    match sub.as_str() {
        "add" | "rm" => {
            if args.len() != 2 {
                return Err(format!("usage: cli-tasks dep {sub} <a> <b>"));
            }
            let a = find_task(uc, &args[0])?;
            let b = find_task(uc, &args[1])?;
            if sub == "add" {
                uc.dep_add(a.id, b.id)?;
            } else {
                uc.dep_rm(a.id, b.id);
            }
            if json_out {
                println!("{}", json!({"task": a.id, "depends_on": b.id, "op": sub}));
            } else {
                println!("#{} {} → depends on #{} ({})", a.id, a.title, b.id, b.title);
            }
        }
        "list" => {
            let arg = args.first().ok_or("usage: cli-tasks dep list <id|title>")?;
            let t = find_task(uc, arg)?;
            let deps = uc.deps_of(t.id);
            let dependents = uc.dependents_of(t.id);
            if json_out {
                println!(
                    "{}",
                    serde_json::to_string_pretty(&json!({
                        "id": t.id,
                        "depends_on": deps,
                        "depended_on_by": dependents,
                    }))
                    .unwrap_or_default()
                );
            } else {
                println!("#{} {}", t.id, t.title);
                println!("  depends on: {}", fmt_ids(uc, &deps));
                println!("  depended on by: {}", fmt_ids(uc, &dependents));
            }
        }
        other => return Err(format!("unknown dep subcommand '{other}' (add|rm|list)")),
    }
    Ok(())
}

/// Render id list as `#id title` pairs.
fn fmt_ids(uc: &UseCase, ids: &[u64]) -> String {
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

/// Resolve `<id|title>` arg → task or usage error.
fn find_task(uc: &UseCase, arg: &str) -> Result<Task, String> {
    uc.resolve(arg)
        .ok_or_else(|| format!("task not found: {arg}"))
}

pub(super) fn cmd_done(uc: &mut UseCase, arg: &str, json: bool) -> Result<(), String> {
    let t = find_task(uc, arg)?;
    uc.done(t.id);
    if json {
        println!("{}", json!({"id": t.id, "status": "done"}));
    } else {
        println!("done #{} {}", t.id, t.title);
    }
    Ok(())
}

pub(super) fn cmd_rm(uc: &mut UseCase, arg: &str, json: bool) -> Result<(), String> {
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

pub(super) fn cmd_show(uc: &UseCase, arg: &str, json: bool) -> Result<(), String> {
    let t = find_task(uc, arg)?;
    if json {
        let mut j = task_json(&t);
        j["depends_on"] = json!(uc.deps_of(t.id));
        j["depended_on_by"] = json!(uc.dependents_of(t.id));
        println!(
            "{}",
            serde_json::to_string_pretty(&j).unwrap_or_default()
        );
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
