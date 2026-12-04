//! SQLite store — `<data-dir>/tasks.db`, table `tasks`.
//!
//! All SQL for the task board lives here; the `TasksOps` adapter
//! (`adapters/tasks.rs`) maps rows to domain types.

use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::{NewTask, Task, TaskStatus};

/// Handle to the task database.
pub struct SqliteDb {
    conn: Connection,
    /// Path to `tasks.db`.
    pub path: PathBuf,
}

impl std::fmt::Debug for SqliteDb {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SqliteDb")
            .field("path", &self.path)
            .finish()
    }
}

impl SqliteDb {
    /// Open `<data-dir>/tasks.db`, creating dir + schema. `None` when
    /// sqlite is unavailable — callers degrade gracefully.
    #[must_use]
    pub fn open(data_dir: &Path) -> Option<Self> {
        std::fs::create_dir_all(data_dir).ok()?;
        let path = crate::application::paths::tasks_db_path(data_dir);
        let conn = Connection::open(&path).ok()?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS tasks(
                id INTEGER PRIMARY KEY,
                title TEXT NOT NULL,
                status TEXT NOT NULL,
                priority INTEGER NOT NULL DEFAULT 1,
                notes TEXT NOT NULL DEFAULT '',
                due TEXT NOT NULL DEFAULT '',
                ord INTEGER NOT NULL DEFAULT 0
             );
             CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status, ord);",
        )
        .ok()?;
        Some(Self { conn, path })
    }

    /// All tasks ordered by id.
    pub fn all(&self) -> rusqlite::Result<Vec<Task>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, title, status, priority, notes, due FROM tasks ORDER BY id")?;
        let rows = stmt.query_map([], row_to_task)?;
        rows.collect()
    }

    /// One task by id.
    pub fn get(&self, id: u64) -> rusqlite::Result<Option<Task>> {
        self.conn
            .query_row(
                "SELECT id, title, status, priority, notes, due FROM tasks WHERE id = ?1",
                params![id as i64],
                row_to_task,
            )
            .optional()
    }

    /// Highest assigned id.
    pub fn max_id(&self) -> rusqlite::Result<u64> {
        self.conn
            .query_row("SELECT COALESCE(MAX(id), 0) FROM tasks", [], |r| {
                r.get::<_, i64>(0)
            })
            .map(|v| v as u64)
    }

    /// Insert a task with an explicit id (next = `max_id + 1`).
    pub fn insert(&self, id: u64, task: &NewTask) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO tasks(id, title, status, priority, notes, due, ord)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                id as i64,
                task.title,
                task.status.label(),
                task.priority as i64,
                task.notes,
                task.due,
                id as i64
            ],
        )?;
        Ok(())
    }

    /// Update one field. Each setter is a tiny prepared statement.
    fn set<T: rusqlite::ToSql>(&self, id: u64, sql: &str, value: T) -> rusqlite::Result<bool> {
        Ok(self.conn.execute(sql, params![value, id as i64])? > 0)
    }

    /// Set status.
    pub fn set_status(&self, id: u64, status: TaskStatus) -> rusqlite::Result<bool> {
        self.set(
            id,
            "UPDATE tasks SET status = ?1 WHERE id = ?2",
            status.label(),
        )
    }

    /// Set priority.
    pub fn set_priority(&self, id: u64, priority: u8) -> rusqlite::Result<bool> {
        self.set(
            id,
            "UPDATE tasks SET priority = ?1 WHERE id = ?2",
            priority as i64,
        )
    }

    /// Set notes.
    pub fn set_notes(&self, id: u64, notes: &str) -> rusqlite::Result<bool> {
        self.set(id, "UPDATE tasks SET notes = ?1 WHERE id = ?2", notes)
    }

    /// Set due date.
    pub fn set_due(&self, id: u64, due: &str) -> rusqlite::Result<bool> {
        self.set(id, "UPDATE tasks SET due = ?1 WHERE id = ?2", due)
    }

    /// Rename (set title).
    pub fn rename(&self, id: u64, title: &str) -> rusqlite::Result<bool> {
        self.set(id, "UPDATE tasks SET title = ?1 WHERE id = ?2", title)
    }

    /// Delete a task.
    pub fn delete(&self, id: u64) -> rusqlite::Result<bool> {
        Ok(self
            .conn
            .execute("DELETE FROM tasks WHERE id = ?1", params![id as i64])?
            > 0)
    }
}

/// Map a sqlite row to a domain [`Task`].
fn row_to_task(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    let status: String = row.get(2)?;
    Ok(Task {
        id: row.get::<_, i64>(0)? as u64,
        title: row.get(1)?,
        status: TaskStatus::parse(&status).unwrap_or(TaskStatus::Todo),
        priority: row.get::<_, i64>(3)?.clamp(0, 2) as u8,
        notes: row.get(4)?,
        due: row.get(5)?,
    })
}
