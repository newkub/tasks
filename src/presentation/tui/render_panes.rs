//! Tasks body panes — list+detail split and the kanban board.
//! Split from `render.rs` for the 250-line rule.

use ratatui::layout::{Constraint, Direction, Layout, Rect};
use ratatui::style::Style;
use ratatui::text::{Line, Span};
use ratatui::widgets::{Paragraph, Widget};
use ratatui::Frame;
use ratatui_ui::Panel;

use crate::domain::{priority_label, Task, TaskStatus};

use super::app::TasksApp;
use super::render::task_line;

impl TasksApp {
    /// List pane + detail pane.
    pub(crate) fn render_split(&mut self, area: Rect, frame: &mut Frame<'_>) {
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
    pub(crate) fn render_kanban(&self, area: Rect, frame: &mut Frame<'_>) {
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
