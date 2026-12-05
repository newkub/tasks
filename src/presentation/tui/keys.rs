//! Key handling for the tasks TUI — routing + normal-mode keys.
//! Text-entry modes and delete confirmation live in `keys_edit.rs`.

use crossterm::event::{KeyCode, KeyEvent};

use super::app::{Mode, TasksApp};
use super::keys_edit::TextTarget;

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


