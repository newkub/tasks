//! Argument parsing for `cli-tasks` subcommands.
//!
//! Produces [`Args`]: global flags (`--data-dir`, `--json`,
//! `--overdue`), positional args, and per-command `--key value` /
//! `--key=value` options. Unknown `--*` flags are usage errors.

use std::collections::BTreeMap;
use std::path::PathBuf;

/// Parsed global flags + positional args + per-command `--opts`.
pub(crate) struct Args {
    /// `--data-dir` value (env/`~/cli-tasks` fallback in `paths`).
    pub data_dir: Option<PathBuf>,
    /// `--json` machine-readable output.
    pub json: bool,
    /// `--overdue` boolean flag (due command).
    pub overdue: bool,
    /// `--key value` / `--key=value` options (`status`, `priority`,
    /// `desc`, `due`, `title`, `tag`, `assignee`, `project`, `every`,
    /// `within`, `out`).
    pub opts: BTreeMap<String, String>,
    /// Positional arguments (command name first).
    pub positional: Vec<String>,
}

/// Option flags that consume a value.
const VALUE_OPTS: &[&str] = &[
    "status", "priority", "desc", "due", "title", "tag", "tags", "assignee",
    "project", "every", "within", "out",
];

/// Parse argv (after the binary name). `--data-dir` accepts `=v` or a
/// following value; `--json`/`--overdue` are flags; `VALUE_OPTS` take
/// values. Unknown `--*` → usage error.
pub(crate) fn parse(args: &[String]) -> Result<Args, String> {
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

/// Require zero positional args.
pub(crate) fn no_args(args: &[String]) -> Result<(), String> {
    if args.is_empty() {
        Ok(())
    } else {
        Err(format!("unexpected argument '{}'", args[0]))
    }
}

/// Require exactly one positional arg.
pub(crate) fn one_arg<'a>(args: &'a [String], usage: &str) -> Result<&'a str, String> {
    match args {
        [name] => Ok(name.as_str()),
        [] => Err(format!("missing argument — usage: cli-tasks {usage}")),
        _ => Err(format!("too many arguments — usage: cli-tasks {usage}")),
    }
}
