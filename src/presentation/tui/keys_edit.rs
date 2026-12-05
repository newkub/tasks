//! Text-entry modes (`/` filter, `n` new, `e` rename, `o` notes, `u` due)
//! and delete confirmation for the tasks TUI. Split from `keys.rs`.

use crossterm::event::{KeyCode, KeyEvent, KeyModifiers};

use crate::domain::TaskStatus;

use super::app::{Mode, TasksApp};

/// Which text field `text_key` is editing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TextTarget {
    /// `/` title filter.
    Filter,
    /// `n` new task title.
    New,
    /// `e` rename title.
    Rename,
    /// `o` notes.
    Note,
    /// `u` due date.
    Due,
}

impl TasksApp {
    /// Shared text-input handling for all entry modes.
    pub(crate) fn text_key(&mut self, key: KeyEvent, target: TextTarget) {
        match key.code {
            KeyCode::Esc => {
                self.mode = Mode::Normal;
                if target == TextTarget::Filter {
                    self.filter.clear();
                    self.sel = 0;
                }
                self.input.clear();
            }
            KeyCode::Enter => {
                self.mode = Mode::Normal;
                let input = std::mem::take(&mut self.input);
                match target {
                    TextTarget::Filter => {
                        self.filter = input;
                        self.sel = 0;
                    }
                    TextTarget::New => {
                        if !input.trim().is_empty() {
                            match self.uc.add(&input, TaskStatus::Todo, 1, "", "") {
                                Ok(t) => {
                                    self.refresh();
                                    self.sel = self
                                        .rows()
                                        .iter()
                                        .position(|r| r.id == t.id)
                                        .unwrap_or(0);
                                    self.status(format!("Added #{}", t.id));
                                }
                                Err(e) => self.status(e),
                            }
                        }
                    }
                    TextTarget::Rename => {
                        if let Some(t) = self.selected() {
                            match self.uc.rename(t.id, &input) {
                                Ok(true) => self.after_mutation("Renamed"),
                                Ok(false) => self.status("Rename failed"),
                                Err(e) => self.status(e),
                            }
                        }
                    }
                    TextTarget::Note => {
                        if let Some(t) = self.selected() {
                            self.uc.set_notes(t.id, &input);
                            self.after_mutation("Note saved");
                        }
                    }
                    TextTarget::Due => {
                        if let Some(t) = self.selected() {
                            match self.uc.set_due(t.id, &input) {
                                Ok(true) => self.after_mutation("Due saved"),
                                Ok(false) => self.status("Due update failed"),
                                Err(e) => self.status(e),
                            }
                        }
                    }
                }
                self.input.clear();
            }
            KeyCode::Backspace => {
                self.input.pop();
                if target == TextTarget::Filter {
                    self.filter = self.input.clone();
                    self.sel = 0;
                }
            }
            KeyCode::Char(c)
                if !key
                    .modifiers
                    .contains(KeyModifiers::CONTROL | KeyModifiers::ALT) =>
            {
                self.input.push(c);
                if target == TextTarget::Filter {
                    self.filter = self.input.clone();
                    self.sel = 0;
                }
            }
            _ => {}
        }
    }

    /// `y`/`n`/`Esc` for the delete confirmation.
    pub(crate) fn confirm_key(&mut self, key: KeyEvent) {
        match key.code {
            KeyCode::Char('y') | KeyCode::Char('Y') | KeyCode::Enter => self.delete_pending(),
            KeyCode::Char('n') | KeyCode::Esc | KeyCode::Char('q') => {
                self.pending_delete = None;
                self.mode = Mode::Normal;
            }
            _ => {}
        }
    }

    /// `d` — delete immediately or ask for confirmation per settings.
    pub(crate) fn request_delete(&mut self) {
        let Some(t) = self.selected() else { return };
        if self.settings.get("tasks.confirm_delete", "off") == "on" {
            self.pending_delete = Some(t.id);
            self.mode = Mode::ConfirmDelete;
        } else {
            self.uc.delete(t.id);
            self.after_mutation(format!("Deleted #{}", t.id));
        }
    }

    /// Confirmed delete.
    fn delete_pending(&mut self) {
        if let Some(id) = self.pending_delete.take() {
            self.uc.delete(id);
            self.after_mutation("Deleted".to_string());
        }
        self.mode = Mode::Normal;
    }

    /// Shared post-mutation refresh + selection fixup.
    pub(crate) fn after_mutation(&mut self, msg: impl Into<String>) {
        self.refresh();
        self.sel = self.sel.min(self.rows().len().saturating_sub(1));
        self.status(msg);
    }
}
