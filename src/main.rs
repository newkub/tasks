//! `cli-tasks` — dual-mode entry point.
//!
//! - `cli-tasks` (no args) or `cli-tasks tui` → interactive ratatui TUI.
//! - `cli-tasks <subcommand>` → non-interactive text/`--json` output.
//!
//! Global flags: `--data-dir <path>` (or `CLI_TASKS_HOME` env, default
//! `~/cli-tasks`), `--json`.

mod cli;

use std::process::ExitCode;

use cli_tasks::presentation::tui;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match cli::dispatch(args) {
        Ok(cli::Outcome::Interactive(dir)) => match tui::run(dir) {
            Ok(()) => ExitCode::SUCCESS,
            Err(e) => {
                eprintln!("cli-tasks: {e}");
                ExitCode::FAILURE
            }
        },
        Ok(cli::Outcome::Done) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("cli-tasks: {e}");
            ExitCode::from(2)
        }
    }
}
