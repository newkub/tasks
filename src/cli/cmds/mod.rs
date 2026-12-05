//! `cmd_*` handlers for the non-interactive subcommands.
//!
//! Split by concern: [`board`] (list/add/edit/search/done/rm/move/show),
//! [`report`] (export/import/stats/due), [`dep`] (dependencies) and
//! [`common`] (shared option/JSON/lookup helpers). `cli/mod.rs` calls
//! the re-exported `cmd_*` functions.

mod board;
mod common;
mod dep;
mod report;

pub(crate) use board::{
    cmd_add, cmd_done, cmd_edit, cmd_list, cmd_move, cmd_rm, cmd_search, cmd_show,
};
pub(crate) use dep::cmd_dep;
pub(crate) use report::{cmd_due, cmd_export, cmd_import, cmd_stats};
