//! Dependency commands — `dep add|rm|list`.

use serde_json::json;

use super::common::*;

/// `dep add|rm|list <a> [<b>]` — task dependencies (`a` depends on `b`).
pub(crate) fn cmd_dep(uc: &mut UseCase, rest: &[String], json_out: bool) -> Result<(), String> {
    let (sub, args) = rest
        .split_first()
        .ok_or("usage: cli-tasks dep add|rm <a> <b> | dep list <id|title>")?;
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
                print_json(&json!({"task": a.id, "depends_on": b.id, "op": sub}));
            } else {
                println!(
                    "#{} {} → depends on #{} ({})",
                    a.id, a.title, b.id, b.title
                );
            }
        }
        "list" => {
            let arg = args.first().ok_or("usage: cli-tasks dep list <id|title>")?;
            let t = find_task(uc, arg)?;
            let deps = uc.deps_of(t.id);
            let dependents = uc.dependents_of(t.id);
            if json_out {
                print_json(&json!({
                    "id": t.id,
                    "depends_on": deps,
                    "depended_on_by": dependents,
                }));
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
