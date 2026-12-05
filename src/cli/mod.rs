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
struct Args {
    data_dir: Option<PathBuf>,
    json: bool,
    /// `--key value` / `--key=value` options (`status`, `priority`,
    /// `desc`, `due`).
    opts: BTreeMap<String, String>,
    positional: Vec<String>,
}

/// Option flags that consume a value.
const VALUE_OPTS: &[&str] = &["status", "priority", "desc", "due"];

/// Parse argv (after the binary name). `--data-dir` accepts `=v` or a
/// following value; `--json` is a flag; `VALUE_OPTS` take values.
/// Unknown `--*` → usage error.
fn parse(args: &[String]) -> Result<Args, String> {
    let mut a = Args {
        data_dir: None,
        json: false,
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
         \x20   list [--status s]          list tasks\n\
         \x20   add <title> [--status s] [--priority p] [--desc t] [--due YYYY-MM-DD]\n\
         \x20                                create a task (default status todo, priority med)\n\
         \x20   done <id|title>             mark a task done\n\
         \x20   rm <id|title>               delete a task\n\
         \x20   move <id|title> <status>    move to todo|doing|done\n\
         \x20   show <id|title>             show task details\n\
         \n\
         FLAGS:\n\
         \x20   --data-dir <dir>            data dir (env CLI_TASKS_HOME, default ~/cli-tasks)\n\
         \x20   --json                      machine-readable output\n\
         \x20   --status <s>                todo|doing|done (list/add)\n\
         \x20   --priority <p>              low|med|high or 0|1|2 (add)\n\
         \x20   --desc <text>               notes/description (add)\n\
         \x20   --due <YYYY-MM-DD>          due date (add)\n\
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


