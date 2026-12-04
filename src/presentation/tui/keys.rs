//! Key handling for the tasks TUI.

use crossterm::event::{KeyCode, KeyEvent, KeyModifiers};

use crate::domain::TaskStatus;

use super::app::{Mode, TasksApp};

impl TasksApp {
    /// Route a key event to the active mode.
    pub fn handle_key(&mut self, key: KeyEvent) {
        match self.mode {
            Mode::Normal => self.normal_key(key),
            Mode::Filter => self.text_key(key, TextTarget::Filter),
            Mode::New => self.text_key(key, TextTarget::New),
            Mode::Rename => self.text_key(key, TextTarget::Rename),
            Mode::Note => self.text_key(key, TextTarget::Note),
            Mode::Due => self.text_key(key, TextTarget::Due),
            Mode::ConfirmDelete => self.confirm_key(key),
        }
    }

    /// Normal-mode keys.
    fn normal_key(&mut self, key: KeyEvent) {
        let len = self.rows().len();
        match key.code {
            KeyCode::Char('q') | KeyCode::Esc => self.should_quit = true,
            KeyCode::Char('j') | KeyCode::Down => {
                if self.focus_detail {
                    self.scroll = self.scroll.saturating_add(1);
                } else if self.sel + 1 >= len && len > 0 {
                    self.focus_detail = true;
                } else {
                    self.sel = (self.sel + 1).min(len.saturating_sub(1));
                }
            }
            KeyCode::Char('k') | KeyCode::Up => {
                if self.focus_detail {
                    if self.scroll == 0 {
                        self.focus_detail = false;
                    } else {
                        self.scroll -= 1;
                    }
                } else {
                    self.sel = self.sel.saturating_sub(1);
                }
            }
            KeyCode::Left => self.focus_detail = false,
            KeyCode::Right => self.focus_detail = true,
            KeyCode::Char('g') => {
                self.sel = 0;
                self.scroll = 0;
            }
            KeyCode::Char('G') => {
                self.sel = len.saturating_sub(1);
            }
            KeyCode::PageDown => self.scroll = self.scroll.saturating_add(10),
            KeyCode::PageUp => self.scroll = self.scroll.saturating_sub(10),
            KeyCode::Char('/') => {
                self.mode = Mode::Filter;
                self.input.clear();
            }
            KeyCode::Char('n') => {
                self.mode = Mode::New;
                self.input.clear();
            }
            KeyCode::Char('e') => {
                if let Some(t) = self.selected() {
                    self.mode = Mode::Rename;
                    self.input = t.title;
                }
            }
            KeyCode::Char('o') => {
                if let Some(t) = self.selected() {
                    self.mode = Mode::Note;
                    self.input = t.notes;
                }
            }
            KeyCode::Char('u') => {
                if let Some(t) = self.selected() {
                    self.mode = Mode::Due;
                    self.input = t.due;
                }
            }
            KeyCode::Char('x') | KeyCode::Char(' ') => {
                if let Some(t) = self.selected() {
                    self.uc.cycle_status(t.id);
                    self.after_mutation("");
                }
            }
            KeyCode::Char('p') => {
                if let Some(t) = self.selected() {
                    self.uc.cycle_priority(t.id);
                    self.after_mutation("");
                }
            }
            KeyCode::Char('[') => self.move_status(-1),
            KeyCode::Char(']') => self.move_status(1),
            KeyCode::Char('d') => self.request_delete(),
            KeyCode::Char('v') => self.kanban = !self.kanban,
            KeyCode::Char('R') => self.refresh(),
            _ => {}
        }
    }

    /// `[ `/` ]` — move selected task one status column.
    fn move_status(&mut self, dir: i32) {
        let Some(t) = self.selected() else { return };
        self.uc.move_to(t.id, t.status.shifted(dir));
        self.after_mutation("");
    }

    /// Shared text-input handling for all entry modes.
    fn text_key(&mut self, key: KeyEvent, target: TextTarget) {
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
                                    self.sel =
                                        self.rows().iter().position(|r| r.id == t.id).unwrap_or(0);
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
    fn confirm_key(&mut self, key: KeyEvent) {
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
    fn request_delete(&mut self) {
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
    fn after_mutation(&mut self, msg: impl Into<String>) {
        self.refresh();
        self.sel = self.sel.min(self.rows().len().saturating_sub(1));
        self.status(msg);
    }

    /// Mouse wheel — scroll the detail pane when enabled.
    pub fn handle_mouse(&mut self, mouse: crossterm::event::MouseEvent) {
        use crossterm::event::MouseEventKind;
        if !self.mouse || self.mode != Mode::Normal {
            return;
        }
        match mouse.kind {
            MouseEventKind::ScrollDown => self.scroll = self.scroll.saturating_add(3),
            MouseEventKind::ScrollUp => self.scroll = self.scroll.saturating_sub(3),
            _ => {}
        }
    }
}

/// Which text field `text_key` is editing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TextTarget {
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
