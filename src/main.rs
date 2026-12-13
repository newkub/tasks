//! `tasks` — dual-mode entry point.
//!
//! - `tasks` (no args) or `tasks tui` → interactive ratatui TUI.
//! - `tasks <subcommand>` → non-interactive text/`--json` output.
//!
//! Global flags: `--data-dir <path>` (or `TASKS_HOME` env, default
//! `~/tasks`), `--json`.

mod cli;

use std::process::ExitCode;

use tasks::presentation::tui;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match cli::dispatch(args) {
        Ok(cli::Outcome::Interactive(dir)) => match tui::run(dir) {
            Ok(()) => ExitCode::SUCCESS,
            Err(e) => {
                eprintln!("tasks: {e}");
                ExitCode::FAILURE
            }
        },
        Ok(cli::Outcome::Done) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("tasks: {e}");
            ExitCode::from(2)
        }
    }
}
