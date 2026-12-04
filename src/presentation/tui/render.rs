//! Frame rendering for the tasks TUI.

use ratatui::layout::{Constraint, Direction, Layout, Rect};
use ratatui::style::Style;
use ratatui::text::{Line, Span};
use ratatui::widgets::{Paragraph, Widget};
use ratatui::Frame;
use ratatui_ui::Panel;

use crate::domain::{priority_label, Task, TaskStatus};

use super::app::{Mode, TasksApp};
use super::theme::selection_bg;

impl TasksApp {
    /// Draw the whole frame.
    pub fn render(&mut self, frame: &mut Frame<'_>) {
        let area = frame.area();
        frame.render_widget(
            Paragraph::new("").style(Style::new().bg(self.theme.bg)),
            area,
        );

        let rows = Layout::default()
            .direction(Direction::Vertical)
            .constraints([
                Constraint::Length(1),
                Constraint::Min(0),
                Constraint::Length(1),
            ])
            .split(area);

        self.render_header(rows[0], frame);
        self.render_body(rows[1], frame);
        self.render_footer(rows[2], frame);

        if self.mode == Mode::ConfirmDelete {
            self.render_confirm(frame);
        }
    }

    /// `cli-tasks — <data-dir>` title line.
    fn render_header(&self, area: Rect, frame: &mut Frame<'_>) {
        let title = format!(" cli-tasks · {} ", self.data_dir.display());
        let line = Line::from(vec![
            Span::styled(title, self.theme.primary_style()),
            Span::styled(
                format!(
                    " {} task{} ",
                    self.tasks.len(),
                    if self.tasks.len() == 1 { "" } else { "s" }
                ),
                self.theme.muted_style(),
            ),
        ]);
        Paragraph::new(line).render(area, frame.buffer_mut());
    }

    /// Task list | detail, or the kanban board.
    fn render_body(&mut self, area: Rect, frame: &mut Frame<'_>) {
        if self.kanban {
            self.render_kanban(area, frame);
        } else {
            self.render_split(area, frame);
        }
    }

    /// List pane + detail pane.
    fn render_split(&mut self, area: Rect, frame: &mut Frame<'_>) {
        let cols = Layout::default()
            .direction(Direction::Horizontal)
            .constraints([Constraint::Length(38), Constraint::Min(0)])
            .split(area);

        // --- left: task list ---
        let title = if self.filter.is_empty() {
            " Tasks ".to_string()
        } else {
            format!(" Tasks /{} ", self.filter)
        };
        let block = Panel::new(&self.theme).title(title).into_block();
        let inner = block.inner(cols[0]);
        block.render(cols[0], frame.buffer_mut());
        let rows = self.rows();
        let today = crate::domain::today();
        let lines: Vec<Line<'static>> = rows
            .iter()
            .enumerate()
            .map(|(i, t)| task_line(t, &today, i == self.sel && !self.focus_detail, &self.theme))
            .collect();
        Paragraph::new(ratatui::text::Text::from(lines)).render(inner, frame.buffer_mut());

        // --- right: detail ---
        let block = Panel::new(&self.theme)
            .title(format!(
                " #{} · j/k move · / filter · n new · e rename · o notes · u due · x status · p prio · [ ] move · d del · v kanban · q quit ",
                rows.get(self.sel).map(|t| t.id).unwrap_or(0)
            ))
            .into_block();
        let inner = block.inner(cols[1]);
        block.render(cols[1], frame.buffer_mut());
        if let Some(t) = rows.get(self.sel) {
            let text = detail_text(t, &today, &self.theme);
            Paragraph::new(text)
                .scroll((self.scroll, 0))
                .render(inner, frame.buffer_mut());
        } else {
            Paragraph::new("(no tasks — press n to add)")
                .style(Style::new().fg(self.theme.muted))
                .render(inner, frame.buffer_mut());
        }
    }

    /// Three-column kanban by status.
    fn render_kanban(&self, area: Rect, frame: &mut Frame<'_>) {
        let cols = Layout::default()
            .direction(Direction::Horizontal)
            .constraints([
                Constraint::Percentage(33),
                Constraint::Percentage(34),
                Constraint::Percentage(33),
            ])
            .split(area);
        let rows = self.rows();
        let today = crate::domain::today();
        for (i, status) in TaskStatus::ALL.iter().enumerate() {
            let block = Panel::new(&self.theme)
                .title(format!(" {} ", status.label()))
                .into_block();
            let inner = block.inner(cols[i]);
            block.render(cols[i], frame.buffer_mut());
            let lines: Vec<Line<'static>> = rows
                .iter()
                .filter(|t| t.status == *status)
                .map(|t| {
                    let overdue = t.overdue(&today);
                    let mut spans = vec![
                        Span::styled(format!("#{} ", t.id), self.theme.muted_style()),
                        Span::styled(
                            t.title.clone(),
                            if overdue {
                                Style::new().fg(self.theme.error)
                            } else {
                                self.theme.fg_style()
                            },
                        ),
                    ];
                    if !t.due.is_empty() {
                        spans.push(Span::styled(
                            format!("  {}{}", if overdue { "⚠ " } else { "📅 " }, t.due),
                            self.theme.muted_style(),
                        ));
                    }
                    Line::from(spans)
                })
                .collect();
            Paragraph::new(ratatui::text::Text::from(lines)).render(inner, frame.buffer_mut());
        }
    }

    /// Status/footer line — mode prompt or last message.
    fn render_footer(&self, area: Rect, frame: &mut Frame<'_>) {
        let line = match self.mode {
            Mode::Filter => Line::from(vec![
                Span::styled(" filter: ", self.theme.primary_style()),
                Span::raw(self.input.clone()),
                Span::styled("  (Enter ok · Esc clear)", self.theme.muted_style()),
            ]),
            Mode::New => Line::from(vec![
                Span::styled(" new task: ", self.theme.primary_style()),
                Span::raw(self.input.clone()),
                Span::styled("  (Enter add · Esc cancel)", self.theme.muted_style()),
            ]),
            Mode::Rename => Line::from(vec![
                Span::styled(" rename: ", self.theme.primary_style()),
                Span::raw(self.input.clone()),
                Span::styled("  (Enter save · Esc cancel)", self.theme.muted_style()),
            ]),
            Mode::Note => Line::from(vec![
                Span::styled(" notes: ", self.theme.primary_style()),
                Span::raw(self.input.clone()),
                Span::styled("  (Enter save · Esc cancel)", self.theme.muted_style()),
            ]),
            Mode::Due => Line::from(vec![
                Span::styled(" due YYYY-MM-DD: ", self.theme.primary_style()),
                Span::raw(self.input.clone()),
                Span::styled("  (Enter save · Esc cancel)", self.theme.muted_style()),
            ]),
            Mode::ConfirmDelete => Line::from(Span::styled(
                " delete selected task? y/n",
                self.theme.warning_style(),
            )),
            Mode::Normal => Line::from(Span::styled(
                if self.message.is_empty() {
                    format!(" {} ", self.data_dir.display())
                } else {
                    format!(" {} ", self.message)
                },
                self.theme.muted_style(),
            )),
        };
        Paragraph::new(line).render(area, frame.buffer_mut());
    }

    /// Centered delete-confirmation popup.
    fn render_confirm(&self, frame: &mut Frame<'_>) {
        let Some(t) = self.selected() else { return };
        let text = format!("Delete task #{} \"{}\"?", t.id, t.title);
        let w = (text.chars().count() as u16 + 8).min(frame.area().width.saturating_sub(4));
        let h = 5u16;
        let area = Rect {
            x: frame.area().width.saturating_sub(w) / 2,
            y: frame.area().height.saturating_sub(h) / 2,
            width: w,
            height: h,
        };
        let block = Panel::new(&self.theme)
            .title(" confirm ")
            .highlight(true, &self.theme)
            .into_block();
        let inner = block.inner(area);
        block.render(area, frame.buffer_mut());
        Paragraph::new(text).render(inner, frame.buffer_mut());
    }
}

/// One list row: status glyph + priority marker + title + due.
fn task_line(t: &Task, today: &str, sel: bool, theme: &ratatui_ui::Theme) -> Line<'static> {
    let (mark, color) = match t.status {
        TaskStatus::Todo => ("○", theme.muted),
        TaskStatus::Doing => ("◐", theme.warning),
        TaskStatus::Done => ("●", theme.success),
    };
    let style = if sel {
        Style::new().bg(selection_bg())
    } else {
        theme.fg_style()
    };
    let overdue = t.overdue(today);
    let due = if t.due.is_empty() {
        String::new()
    } else {
        format!("  {}{}", if overdue { "⚠ " } else { "📅 " }, t.due)
    };
    Line::from(vec![
        Span::styled(if sel { "● " } else { "  " }, theme.primary_style()),
        Span::styled(format!("{mark} "), Style::new().fg(color)),
        Span::styled(
            format!(
                "#{} {}{}{}",
                t.id,
                ["·", "◆", "▲"][t.priority.min(2) as usize],
                t.title,
                due
            ),
            if overdue {
                Style::new()
                    .fg(theme.error)
                    .bg(if sel { selection_bg() } else { theme.bg })
            } else {
                style
            },
        ),
        Span::styled(format!("  {}", t.status.label()), theme.muted_style()),
    ])
}

/// Detail pane text for the selected task.
fn detail_text(t: &Task, today: &str, theme: &ratatui_ui::Theme) -> ratatui::text::Text<'static> {
    let mut lines = vec![Line::from(Span::styled(
        format!(
            " #{} {} · {} · {}\n",
            t.id,
            t.title,
            t.status.label(),
            priority_label(t.priority)
        ),
        theme.fg_style(),
    ))];
    if !t.due.is_empty() {
        let overdue = t.overdue(today);
        lines.push(Line::from(Span::styled(
            format!(
                " due: {}{}\n",
                t.due,
                if overdue { "  (overdue)" } else { "" }
            ),
            if overdue {
                Style::new().fg(theme.error)
            } else {
                theme.muted_style()
            },
        )));
    }
    if t.notes.is_empty() {
        lines.push(Line::from(Span::styled(
            " notes: (none — press o to edit)",
            theme.muted_style(),
        )));
    } else {
        lines.push(Line::from(Span::styled(" notes:", theme.muted_style())));
        for l in t.notes.lines() {
            lines.push(Line::from(Span::raw(l.to_string())));
        }
    }
    ratatui::text::Text::from(lines)
}
