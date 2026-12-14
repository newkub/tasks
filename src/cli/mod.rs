//! Non-interactive subcommands for `tasks`.
//!
//! All commands go through the `TasksOps` port (`TasksUseCase`) so the CLI
//! and the TUI share the same sqlite store. Arg parsing lives in
//! [`args`], dispatch + usage here, handlers in [`cmds`].

mod args;
mod cmds;

use std::path::PathBuf;

use tasks::adapters::tasks::TaskStore;
use tasks::application::paths;
use tasks::application::tasks::TasksUseCase;

pub(crate) use args::Args;
use args::{no_args, one_arg, parse};

/// Result of dispatching CLI args.
pub enum Outcome {
    /// Launch the interactive TUI with this data dir.
    Interactive(PathBuf),
    /// Command finished; exit 0.
    Done,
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
                return Err("usage: tasks move <id|title> <todo|doing|done>".into());
            }
            cmds::cmd_move(&mut uc, &rest[0], &rest[1], a.json)?;
            Ok(Outcome::Done)
        }
        "show" => {
            let id = one_arg(rest, "show <id|title>")?;
            cmds::cmd_show(&uc, id, a.json)?;
            Ok(Outcome::Done)
        }
        "mcp" => {
            tasks::mcp::serve()?;
            Ok(Outcome::Done)
        }
        other => Err(format!("unknown command '{other}' — try `tasks help`")),
    }
}

fn print_usage() {
    println!(
        "tasks — task board CLI + TUI\n\
         \n\
         USAGE:\n\
         \x20   tasks [tui] [--data-dir <dir>]        interactive TUI (default)\n\
         \x20   tasks <cmd> [args] [--json] [--data-dir <dir>]\n\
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
         \x20   --data-dir <dir>            data dir (env TASKS_HOME, default ~/tasks)\n\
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
