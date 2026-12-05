//! SQLite store — `<data-dir>/tasks.db`, tables `tasks` + `task_deps`.
//!
//! All SQL for the task board lives here; the `TasksOps` adapter
//! (`adapters/tasks.rs`) maps rows to domain types. Schema is created
//! on open and extended via `ALTER TABLE` migrations for columns added
//! after the first release (`project`, `assignee`, `tags`, `every`).

use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::{NewTask, Task, TaskPatch, TaskStatus};

/// `ALTER TABLE` fragment per migrated column.
const COLUMN_DEFS: &[(&str, &str)] = &[
    ("project", "TEXT NOT NULL DEFAULT ''"),
    ("assignee", "TEXT NOT NULL DEFAULT ''"),
    ("tags", "TEXT NOT NULL DEFAULT ''"),
    ("every", "TEXT NOT NULL DEFAULT ''"),
];

/// Comma used to serialize the tag list in the `tags` column.
const TAG_SEP: char = ',';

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
             CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status, ord);
             CREATE TABLE IF NOT EXISTS task_deps(
                task_id INTEGER NOT NULL,
                dep_id INTEGER NOT NULL,
                PRIMARY KEY (task_id, dep_id)
             );
             CREATE INDEX IF NOT EXISTS idx_task_deps_dep ON task_deps(dep_id);",
        )
        .ok()?;
        let db = Self { conn, path };
        db.migrate().ok()?;
        Some(db)
    }

    /// Add any columns missing from an older `tasks` table.
    fn migrate(&self) -> rusqlite::Result<()> {
        let mut stmt = self.conn.prepare("PRAGMA table_info(tasks)")?;
        let cols: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(1))?
            .collect::<rusqlite::Result<_>>()?;
        for (name, def) in COLUMN_DEFS {
            if !cols.iter().any(|c| c == name) {
                self.conn.execute(
                    &format!("ALTER TABLE tasks ADD COLUMN {name} {def}"),
                    [],
                )?;
            }
        }
        Ok(())
    }

    /// All tasks ordered by id.
    pub fn all(&self) -> rusqlite::Result<Vec<Task>> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {TASK_COLS} FROM tasks ORDER BY id"
        ))?;
        let rows = stmt.query_map([], row_to_task)?;
        rows.collect()
    }

    /// One task by id.
    pub fn get(&self, id: u64) -> rusqlite::Result<Option<Task>> {
        self.conn
            .query_row(
                &format!("SELECT {TASK_COLS} FROM tasks WHERE id = ?1"),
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
            "INSERT INTO tasks(id, title, status, priority, notes, due, ord,
                               project, assignee, tags, every)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                id as i64,
                task.title,
                task.status.label(),
                task.priority as i64,
                task.notes,
                task.due,
                id as i64,
                task.project,
                task.assignee,
                task.tags.join(&TAG_SEP.to_string()),
                task.every,
            ],
        )?;
        Ok(())
    }

    /// Insert a fully-formed task (import path keeps original ids).
    pub fn insert_task(&self, task: &Task) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT OR REPLACE INTO tasks(id, title, status, priority, notes, due, ord,
                               project, assignee, tags, every)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                task.id as i64,
                task.title,
                task.status.label(),
                task.priority as i64,
                task.notes,
                task.due,
                task.id as i64,
                task.project,
                task.assignee,
                task.tags.join(&TAG_SEP.to_string()),
                task.every,
            ],
        )?;
        Ok(())
    }

    /// Wipe `tasks` + `task_deps`, then insert `tasks` (restore).
    pub fn replace_all(&self, tasks: &[Task]) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute("DELETE FROM task_deps", [])?;
        tx.execute("DELETE FROM tasks", [])?;
        for t in tasks {
            tx.execute(
                "INSERT INTO tasks(id, title, status, priority, notes, due, ord,
                                   project, assignee, tags, every)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                params![
                    t.id as i64,
                    t.title,
                    t.status.label(),
                    t.priority as i64,
                    t.notes,
                    t.due,
                    t.id as i64,
                    t.project,
                    t.assignee,
                    t.tags.join(&TAG_SEP.to_string()),
                    t.every,
                ],
            )?;
        }
        tx.commit()
    }

    /// Apply a partial update — one `UPDATE` with only the set fields.
    pub fn patch(&self, id: u64, patch: &TaskPatch) -> rusqlite::Result<bool> {
        let mut sets: Vec<&str> = Vec::new();
        let mut values: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
        macro_rules! field {
            ($col:literal, $val:expr) => {
                if let Some(v) = &$val {
                    sets.push(concat!($col, " = ?"));
                    values.push(Box::new(v.clone()) as Box<dyn rusqlite::ToSql>);
                }
            };
        }
        field!("title", patch.title);
        if let Some(s) = &patch.status {
            sets.push("status = ?");
            values.push(Box::new(s.label().to_string()));
        }
        field!("priority", patch.priority.map(|p| p as i64));
        field!("notes", patch.notes);
        field!("due", patch.due);
        field!("project", patch.project);
        field!("assignee", patch.assignee);
        if let Some(tags) = &patch.tags {
            sets.push("tags = ?");
            values.push(Box::new(tags.join(&TAG_SEP.to_string())));
        }
        field!("every", patch.every);
        if sets.is_empty() {
            return Ok(false);
        }
        // Number the placeholders ?1..?n in order, then append id last.
        let sql = format!(
            "UPDATE tasks SET {} WHERE id = ?{}",
            sets
                .iter()
                .enumerate()
                .map(|(i, s)| s.replace('?', &format!("?{}", i + 1)))
                .collect::<Vec<_>>()
                .join(", "),
            values.len() + 1
        );
        values.push(Box::new(id as i64));
        let refs: Vec<&dyn rusqlite::ToSql> = values.iter().map(|b| b.as_ref()).collect();
        Ok(self.conn.execute(&sql, refs.as_slice())? > 0)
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

    /// Delete a task (and its dependency edges).
    pub fn delete(&self, id: u64) -> rusqlite::Result<bool> {
        self.conn.execute(
            "DELETE FROM task_deps WHERE task_id = ?1 OR dep_id = ?1",
            params![id as i64],
        )?;
        Ok(self
            .conn
            .execute("DELETE FROM tasks WHERE id = ?1", params![id as i64])?
            > 0)
    }

    // -- dependencies -------------------------------------------------

    /// `task` depends on `dep` (no self-edges, idempotent).
    pub fn add_dep(&self, task: u64, dep: u64) -> rusqlite::Result<bool> {
        if task == dep {
            return Ok(false);
        }
        Ok(self.conn.execute(
            "INSERT OR IGNORE INTO task_deps(task_id, dep_id) VALUES(?1, ?2)",
            params![task as i64, dep as i64],
        )? > 0)
    }

    /// Remove a dependency edge.
    pub fn rm_dep(&self, task: u64, dep: u64) -> rusqlite::Result<bool> {
        Ok(self.conn.execute(
            "DELETE FROM task_deps WHERE task_id = ?1 AND dep_id = ?2",
            params![task as i64, dep as i64],
        )? > 0)
    }

    /// Ids `task` depends on.
    pub fn deps_of(&self, task: u64) -> rusqlite::Result<Vec<u64>> {
        self.dep_ids("SELECT dep_id FROM task_deps WHERE task_id = ?1 ORDER BY dep_id", task)
    }

    /// Ids that depend on `task`.
    pub fn dependents_of(&self, task: u64) -> rusqlite::Result<Vec<u64>> {
        self.dep_ids("SELECT task_id FROM task_deps WHERE dep_id = ?1 ORDER BY task_id", task)
    }

    fn dep_ids(&self, sql: &str, id: u64) -> rusqlite::Result<Vec<u64>> {
        let mut stmt = self.conn.prepare(sql)?;
        let rows = stmt.query_map(params![id as i64], |r| r.get::<_, i64>(0))?;
        rows.map(|r| r.map(|v| v as u64)).collect()
    }
}

/// Column list shared by `all()`/`get()` — order matches `row_to_task`.
const TASK_COLS: &str =
    "id, title, status, priority, notes, due, project, assignee, tags, every";

/// Map a sqlite row to a domain [`Task`].
fn row_to_task(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    let status: String = row.get(2)?;
    let tags: String = row.get(8).unwrap_or_default();
    Ok(Task {
        id: row.get::<_, i64>(0)? as u64,
        title: row.get(1)?,
        status: TaskStatus::parse(&status).unwrap_or(TaskStatus::Todo),
        priority: row.get::<_, i64>(3)?.clamp(0, 2) as u8,
        notes: row.get(4)?,
        due: row.get(5)?,
        project: row.get(6).unwrap_or_default(),
        assignee: row.get(7).unwrap_or_default(),
        tags: if tags.is_empty() {
            Vec::new()
        } else {
            tags.split(TAG_SEP).map(|s| s.trim().to_string()).collect()
        },
        every: row.get(9).unwrap_or_default(),
    })
}
