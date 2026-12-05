//! Reporting commands — `export`, `import`, `stats`, `due`.

use std::collections::BTreeMap;

use cli_tasks::domain::{parse_date, priority_label, today, Task, TaskStatus};
use serde_json::{json, Value};

use super::super::Args;
use super::common::*;

pub(crate) fn cmd_export(uc: &UseCase, a: &Args) -> Result<(), String> {
    let tasks = uc.list();
    let body = serde_json::to_string_pretty(&tasks).unwrap_or_else(|_| "[]".into());
    match a.opts.get("out") {
        Some(path) => {
            std::fs::write(path, &body).map_err(|e| format!("export failed: {e}"))?;
            if a.json {
                print_json(&json!({"exported": tasks.len(), "file": path}));
            } else {
                println!("exported {} tasks → {}", tasks.len(), path);
            }
        }
        None => println!("{body}"),
    }
    Ok(())
}

pub(crate) fn cmd_import(uc: &mut UseCase, file: &str, json_out: bool) -> Result<(), String> {
    let body = std::fs::read_to_string(file).map_err(|e| format!("import failed: {e}"))?;
    let tasks: Vec<Task> =
        serde_json::from_str(&body).map_err(|e| format!("invalid export JSON: {e}"))?;
    if !uc.replace_all(&tasks) {
        return Err("store unavailable".into());
    }
    if json_out {
        print_json(&json!({"imported": tasks.len()}));
    } else {
        println!("imported {} tasks", tasks.len());
    }
    Ok(())
}

pub(crate) fn cmd_stats(uc: &UseCase, a: &Args) -> Result<(), String> {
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
        print_json(&json!({
            "total": tasks.len(),
            "project": project.cloned().unwrap_or_default(),
            "by_status": by_status,
            "by_priority": by_priority,
        }));
        return Ok(());
    }
    println!("total: {}", tasks.len());
    for s in TaskStatus::ALL {
        println!(
            "  {:<6} {}",
            s.label(),
            by_status.get(s.label()).copied().unwrap_or(0)
        );
    }
    for p in ["low", "med", "high"] {
        println!("  {:<6} {}", p, by_priority.get(p).copied().unwrap_or(0));
    }
    Ok(())
}

/// `due` — overdue + due-within-`--within Nd` tasks (default 7 days).
pub(crate) fn cmd_due(uc: &UseCase, a: &Args) -> Result<(), String> {
    let within: i64 = match a.opts.get("within") {
        None => 7,
        Some(w) => w
            .trim_end_matches(['d', 'D'])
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
            if (a.overdue && days < 0) || (!a.overdue && (days < 0 || days <= within)) {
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
        print_json(&Value::Array(v));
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
        println!(
            "#{:<4} {:<6} {:<5} {}  due {} ({})",
            t.id,
            t.status.label(),
            priority_label(t.priority),
            t.title,
            t.due,
            when
        );
    }
    Ok(())
}
