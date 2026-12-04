//! The tasks app — owns UI state; keys/render/run live in sibling files.

use std::path::PathBuf;

use ratatui_ui::Theme;

use crate::adapters::settings::Settings;
use crate::adapters::tasks::TaskStore;
use crate::application::settings::SettingsUseCase;
use crate::application::tasks::TasksUseCase;
use crate::domain::Task;
use crate::shared::kernel::Result;

use super::theme::github_dark_dimmed;

/// Modal/input mode the app is in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    /// Normal navigation.
    Normal,
    /// `/` incremental title filter — `input` holds the query.
    Filter,
    /// `n` new task — `input` holds the title.
    New,
    /// `e` rename — `input` holds the new title.
    Rename,
    /// `o` edit notes — `input` holds the notes text.
    Note,
    /// `u` edit due date — `input` holds `YYYY-MM-DD`.
    Due,
    /// `d` delete confirmation (`pending_delete` holds the id).
    ConfirmDelete,
}

/// The cli-tasks application.
pub struct TasksApp {
    /// Tasks use case over the `TasksOps` port.
    pub uc: TasksUseCase<TaskStore>,
    /// Settings use case (`ui.mouse`, `tasks.confirm_delete`).
    pub settings: SettingsUseCase<Settings>,
    /// Resolved data dir (`tasks.db` + `settings.json` live here).
    pub data_dir: PathBuf,
    /// Active theme.
    pub theme: Theme,
    /// Cached task rows.
    pub tasks: Vec<Task>,
    /// Selected row index (filtered view).
    pub sel: usize,
    /// `/` filter text.
    pub filter: String,
    /// Detail pane scroll offset (lines).
    pub scroll: u16,
    /// `v` toggles list ↔ kanban.
    pub kanban: bool,
    /// Current modal mode.
    pub mode: Mode,
    /// Text input for text-entry modes.
    pub input: String,
    /// Task pending deletion in `ConfirmDelete` mode.
    pub pending_delete: Option<u64>,
    /// One-line status message.
    pub message: String,
    /// Set by `q`/`Esc` at top level.
    pub should_quit: bool,
    /// Whether the detail pane is focused.
    pub focus_detail: bool,
    /// Mouse wheel scroll enabled (`ui.mouse` setting).
    pub mouse: bool,
}

impl TasksApp {
    /// Build the app for `data_dir` (db created on demand by the adapter).
    pub fn new(data_dir: PathBuf) -> Result<Self> {
        let store = TaskStore::load(&data_dir);
        let settings = SettingsUseCase::new(Settings::load(&data_dir));
        let mouse = settings.get("ui.mouse", "on") == "on";
        let mut app = Self {
            uc: TasksUseCase::new(store),
            settings,
            data_dir,
            theme: github_dark_dimmed(),
            tasks: vec![],
            sel: 0,
            filter: String::new(),
            scroll: 0,
            kanban: false,
            mode: Mode::Normal,
            input: String::new(),
            pending_delete: None,
            message: String::new(),
            should_quit: false,
            focus_detail: false,
            mouse,
        };
        app.refresh();
        Ok(app)
    }

    /// Reload task rows from the store.
    pub fn refresh(&mut self) {
        self.tasks = self.uc.reload();
        if self.sel >= self.rows().len() {
            self.sel = self.rows().len().saturating_sub(1);
        }
    }

    /// Tasks matching the `/` filter (title or notes substring).
    #[must_use]
    pub fn rows(&self) -> Vec<Task> {
        let f = self.filter.to_lowercase();
        if f.is_empty() {
            return self.tasks.clone();
        }
        self.tasks
            .iter()
            .filter(|t| t.title.to_lowercase().contains(&f) || t.notes.to_lowercase().contains(&f))
            .cloned()
            .collect()
    }

    /// Selected task (filtered view).
    #[must_use]
    pub fn selected(&self) -> Option<Task> {
        self.rows().get(self.sel).cloned()
    }

    /// Set the status line message.
    pub fn status(&mut self, msg: impl Into<String>) {
        self.message = msg.into();
    }
}
