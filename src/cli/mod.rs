//! Non-interactive subcommands for `cli-tasks`.
//!
//! All commands go through the `TasksOps` port (`TasksUseCase`) so the CLI
//! and the TUI share the same sqlite store. Arg parsing + dispatch live
//! here; the individual `cmd_*` handlers live in [`cmds`].

mod cmds;

use std::collections::BTreeMap;
use std::path::PathBuf;

use cli_tasks::adapters::tasks::TaskStore;
use cli_tasks::application::paths;
use cli_tasks::application::tasks::TasksUseCase;

/// Result of dispatching CLI args.
pub enum Outcome {
    /// Launch the interactive TUI with this data dir.
    Interactive(PathBuf),
    /// Command finished; exit 0.
    Done,
}

/// Parsed global flags + positional args + per-command `--opts`.
pub(super) struct Args {
    data_dir: Option<PathBuf>,
    json: bool,
    /// `--overdue` boolean flag (due command).
    overdue: bool,
    /// `--key value` / `--key=value` options (`status`, `priority`,
    /// `desc`, `due`, `title`, `tag`, `assignee`, `project`, `every`,
    /// `within`, `out`).
    opts: BTreeMap<String, String>,
    positional: Vec<String>,
}

/// Option flags that consume a value.
const VALUE_OPTS: &[&str] = &[
    "status", "priority", "desc", "due", "title", "tag", "tags", "assignee",
    "project", "every", "within", "out",
];

/// Parse argv (after the binary name). `--data-dir` accepts `=v` or a
/// following value; `--json` is a flag; `VALUE_OPTS` take values.
/// Unknown `--*` → usage error.
fn parse(args: &[String]) -> Result<Args, String> {
    let mut a = Args {
        data_dir: None,
        json: false,
        overdue: false,
        opts: BTreeMap::new(),
        positional: vec![],
    };
    let mut i = 0;
    while i < args.len() {
        let s = &args[i];
        if let Some(v) = s.strip_prefix("--data-dir=") {
            a.data_dir = Some(PathBuf::from(v));
        } else if s == "--data-dir" {
            i += 1;
            a.data_dir = args.get(i).map(PathBuf::from);
            if a.data_dir.is_none() {
                return Err("--data-dir needs a value".into());
            }
        } else if s == "--json" {
            a.json = true;
        } else if s == "--overdue" {
            a.overdue = true;
        } else if let Some((k, v)) = s.strip_prefix("--").and_then(|r| r.split_once('=')) {
            if VALUE_OPTS.contains(&k) {
                a.opts.insert(k.to_string(), v.to_string());
            } else {
                return Err(format!("unknown flag --{k}"));
            }
        } else if let Some(k) = s.strip_prefix("--") {
            if VALUE_OPTS.contains(&k) {
                i += 1;
                let v = args.get(i).ok_or_else(|| format!("--{k} needs a value"))?;
                a.opts.insert(k.to_string(), v.clone());
            } else {
                return Err(format!("unknown flag --{k}"));
            }
        } else {
            a.positional.push(s.clone());
        }
        i += 1;
    }
    Ok(a)
}

/// Dispatch argv → TUI launch or a subcommand. Errors are usage errors.
pub fn dispatch(args: Vec<String>) -> Result<Outcome, String> {
    let a = parse(&args)?;
    let dir = paths::data_dir(a.data_dir.as_deref());
    let mut uc = TasksUseCase::new(TaskStore::load(&dir));

    let Some(cmd) = a.positional.first().map(String::as_str) else {
        return Ok(Outcome::Interactive(dir));
    };
    let rest = &a.positional[1..];

    match cmd {
        "tui" => Ok(Outcome::Interactive(dir)),
        "help" | "--help" | "-h" => {
            print_usage();
            Ok(Outcome::Done)
        }
        "list" => {
            no_args(rest)?;
            cmds::cmd_list(&uc, &a)?;
            Ok(Outcome::Done)
        }
        "add" => {
            let title = one_arg(rest, "add <title>")?;
            cmds::cmd_add(&mut uc, title, &a)?;
            Ok(Outcome::Done)
        }
        "edit" => {
            let id = one_arg(rest, "edit <id|title>")?;
            cmds::cmd_edit(&mut uc, id, &a)?;
            Ok(Outcome::Done)
        }
        "search" => {
            let q = one_arg(rest, "search <query>")?;
            cmds::cmd_search(&uc, q, a.json)?;
            Ok(Outcome::Done)
        }
        "export" => {
            no_args(rest)?;
            cmds::cmd_export(&uc, &a)?;
            Ok(Outcome::Done)
        }
        "import" => {
            let file = one_arg(rest, "import <file>")?;
            cmds::cmd_import(&mut uc, file, a.json)?;
            Ok(Outcome::Done)
        }
        "stats" => {
            no_args(rest)?;
            cmds::cmd_stats(&uc, &a)?;
            Ok(Outcome::Done)
        }
        "due" => {
            no_args(rest)?;
            cmds::cmd_due(&uc, &a)?;
            Ok(Outcome::Done)
        }
        "dep" => {
            cmds::cmd_dep(&mut uc, rest, a.json)?;
            Ok(Outcome::Done)
        }
        "done" => {
            let id = one_arg(rest, "done <id|title>")?;
            cmds::cmd_done(&mut uc, id, a.json)?;
            Ok(Outcome::Done)
        }
        "rm" | "delete" => {
            let id = one_arg(rest, "rm <id|title>")?;
            cmds::cmd_rm(&mut uc, id, a.json)?;
            Ok(Outcome::Done)
        }
        "move" => {
            if rest.len() != 2 {
                return Err("usage: cli-tasks move <id|title> <todo|doing|done>".into());
            }
            cmds::cmd_move(&mut uc, &rest[0], &rest[1], a.json)?;
            Ok(Outcome::Done)
        }
        "show" => {
            let id = one_arg(rest, "show <id|title>")?;
            cmds::cmd_show(&uc, id, a.json)?;
            Ok(Outcome::Done)
        }
        other => Err(format!("unknown command '{other}' — try `cli-tasks help`")),
    }
}

fn print_usage() {
    println!(
        "cli-tasks — task board CLI + TUI\n\
         \n\
         USAGE:\n\
         \x20   cli-tasks [tui] [--data-dir <dir>]        interactive TUI (default)\n\
         \x20   cli-tasks <cmd> [args] [--json] [--data-dir <dir>]\n\
         \n\
         COMMANDS:\n\
         \x20   list [filters] [--json]    list tasks (--status/--priority/--tag/--assignee/--project)\n\
         \x20   add <title> [--status s] [--priority p] [--desc t] [--due YYYY-MM-DD]\n\
         \x20     [--project p] [--assignee a] [--tags a,b] [--every daily|weekly|<n>d]\n\
         \x20                                create a task (default status todo, priority med)\n\
         \x20   edit <id|title> [--title t] [--status s] [--priority p] [--desc t]\n\
         \x20     [--due d] [--project p] [--assignee a] [--tags a,b] [--every e]\n\
         \x20                                update task fields\n\
         \x20   search <query> [--json]     search title/notes/tags\n\
         \x20   export [--out file]         dump all tasks as JSON\n\
         \x20   import <file>               restore tasks from a JSON export\n\
         \x20   stats [--project p] [--json]  counts per status/priority\n\
         \x20   due [--within Nd] [--overdue] [--json]  tasks due soon / overdue\n\
         \x20   dep add|rm <a> <b>          a depends on b\n\
         \x20   dep list <id|title>         show dependencies\n\
         \x20   done <id|title>             mark a task done\n\
         \x20   rm <id|title>               delete a task\n\
         \x20   move <id|title> <status>    move to todo|doing|done\n\
         \x20   show <id|title>             show task details\n\
         \n\
         FLAGS:\n\
         \x20   --data-dir <dir>            data dir (env CLI_TASKS_HOME, default ~/cli-tasks)\n\
         \x20   --json                      machine-readable output\n\
         \x20   --status <s>                todo|doing|done (list/add/edit)\n\
         \x20   --priority <p>              low|med|high or 0|1|2 (add/edit)\n\
         \x20   --desc <text>               notes/description (add/edit)\n\
         \x20   --due <YYYY-MM-DD>          due date (add/edit)\n\
         \x20   --title <text>              new title (edit)\n\
         \x20   --tags <a,b>                comma-separated tags (add/edit)\n\
         \x20   --every <interval>          recur: daily|weekly|monthly|<n>d|<n>w (add/edit)\n\
         \x20   --within <Nd>               due-soon window in days (due, default 7)\n\
         \x20   --overdue                   only overdue tasks (due)\n\
         \x20   --out <file>                output file (export)\n\
         \n\
         Tasks live in <data-dir>/tasks.db (sqlite)."
    );
}

fn no_args(args: &[String]) -> Result<(), String> {
    if args.is_empty() {
        Ok(())
    } else {
        Err(format!("unexpected argument '{}'", args[0]))
    }
}

fn one_arg<'a>(args: &'a [String], usage: &str) -> Result<&'a str, String> {
    match args {
        [name] => Ok(name.as_str()),
        [] => Err(format!("missing argument — usage: cli-tasks {usage}")),
        _ => Err(format!("too many arguments — usage: cli-tasks {usage}")),
    }
}


