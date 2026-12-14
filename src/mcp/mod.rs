//! MCP server — JSON-RPC 2.0 over stdio (newline-delimited messages).
//!
//! Same transport shape as `apps/files`' MCP server. Task operations go
//! through the same `TasksUseCase`/`TaskStore` the CLI uses; the store
//! resolves to the default data dir unless `data_dir` is passed.

use std::io::{BufRead, Write};
use std::path::PathBuf;

use serde_json::{json, Value};

use crate::adapters::tasks::TaskStore;
use crate::application::paths;
use crate::application::tasks::TasksUseCase;
use crate::domain::TaskStatus;

const PROTOCOL_VERSION: &str = "2024-11-05";

/// Serve MCP on stdin/stdout until EOF. Blocking; returns on stdin close.
pub fn serve() -> std::result::Result<(), String> {
	let stdin = std::io::stdin();
	let mut out = std::io::stdout().lock();
	for line in stdin.lock().lines() {
		let line = line.map_err(|e| format!("stdin: {e}"))?;
		let line = line.trim();
		if line.is_empty() {
			continue;
		}
		match serde_json::from_str::<Value>(line) {
			Ok(req) => handle(&req, &mut out),
			Err(e) => respond_err(&mut out, Value::Null, -32700, &format!("parse error: {e}")),
		}
	}
	Ok(())
}

fn handle(req: &Value, out: &mut impl Write) {
	let id = req.get("id").cloned();
	let method = req.get("method").and_then(Value::as_str).unwrap_or("");
	let Some(id) = id else { return };

	let result = match method {
		"initialize" => Ok(json!({
			"protocolVersion": PROTOCOL_VERSION,
			"capabilities": { "tools": {} },
			"serverInfo": { "name": "tasks", "version": env!("CARGO_PKG_VERSION") },
		})),
		"ping" => Ok(json!({})),
		"tools/list" => Ok(json!({ "tools": tools() })),
		"tools/call" => {
			let params = req.get("params").cloned().unwrap_or(Value::Null);
			call_tool(&params)
		}
		_ => {
			respond_err(out, id, -32601, &format!("method not found: {method}"));
			return;
		}
	};
	match result {
		Ok(v) => respond_ok(out, id, v),
		Err(e) => respond_err(out, id, -32602, &e),
	}
}

fn respond_ok(out: &mut impl Write, id: Value, result: Value) {
	let msg = json!({ "jsonrpc": "2.0", "id": id, "result": result });
	let _ = writeln!(out, "{msg}");
	let _ = out.flush();
}

fn respond_err(out: &mut impl Write, id: Value, code: i64, message: &str) {
	let msg = json!({
		"jsonrpc": "2.0",
		"id": id,
		"error": { "code": code, "message": message },
	});
	let _ = writeln!(out, "{msg}");
	let _ = out.flush();
}

fn str_arg<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
	args.get(key)
		.and_then(Value::as_str)
		.ok_or_else(|| format!("missing argument '{key}'"))
}

fn opt_str<'a>(args: &'a Value, key: &str) -> Option<&'a str> {
	args.get(key).and_then(Value::as_str)
}

fn parse_status(s: &str) -> Result<TaskStatus, String> {
	match s.to_ascii_lowercase().as_str() {
		"todo" => Ok(TaskStatus::Todo),
		"doing" => Ok(TaskStatus::Doing),
		"done" => Ok(TaskStatus::Done),
		other => Err(format!("invalid status '{other}' (todo|doing|done)")),
	}
}

fn task_id_arg(uc: &TasksUseCase<TaskStore>, args: &Value) -> Result<u64, String> {
	let arg = str_arg(args, "id")?;
	uc.resolve(arg)
		.map(|t| t.id)
		.ok_or_else(|| format!("no task matching '{arg}'"))
}

fn tool_result(v: Value) -> Value {
	json!({
		"content": [{ "type": "text", "text": v.to_string() }],
	})
}

fn call_tool(params: &Value) -> std::result::Result<Value, String> {
	let name = params
		.get("name")
		.and_then(Value::as_str)
		.ok_or_else(|| "missing tool name".to_string())?;
	let args = params.get("arguments").cloned().unwrap_or(json!({}));
	let dir_arg = opt_str(&args, "data_dir").map(PathBuf::from);
	let dir = paths::data_dir(dir_arg.as_deref());
	let mut uc = TasksUseCase::new(TaskStore::load(&dir));

	let value = match name {
		"tasks_list" => {
			let status = match opt_str(&args, "status") {
				Some(s) => Some(parse_status(s)?),
				None => None,
			};
			let tasks = uc.list_status(status);
			json!({ "tasks": serde_json::to_value(&tasks).unwrap_or(Value::Null) })
		}
		"tasks_search" => {
			let query = str_arg(&args, "query")?;
			let tasks = uc.search(query);
			json!({ "tasks": serde_json::to_value(&tasks).unwrap_or(Value::Null) })
		}
		"tasks_add" => {
			let title = str_arg(&args, "title")?;
			let status = match opt_str(&args, "status") {
				Some(s) => parse_status(s)?,
				None => TaskStatus::Todo,
			};
			let priority = args.get("priority").and_then(Value::as_u64).unwrap_or(1) as u8;
			let notes = opt_str(&args, "notes").unwrap_or("");
			let due = opt_str(&args, "due").unwrap_or("");
			let task = uc
				.add(title, status, priority, notes, due)
				.map_err(|e| e.to_string())?;
			json!({ "task": serde_json::to_value(&task).unwrap_or(Value::Null) })
		}
		"tasks_done" => {
			let id = task_id_arg(&uc, &args)?;
			let ok = uc.done(id);
			json!({ "id": id, "done": ok })
		}
		"tasks_move" => {
			let id = task_id_arg(&uc, &args)?;
			let status = parse_status(str_arg(&args, "status")?)?;
			let ok = uc.move_to(id, status);
			json!({ "id": id, "status": format!("{status:?}"), "moved": ok })
		}
		"tasks_delete" => {
			let id = task_id_arg(&uc, &args)?;
			let ok = uc.delete(id);
			json!({ "id": id, "deleted": ok })
		}
		_ => return Err(format!("unknown tool: {name}")),
	};
	Ok(tool_result(value))
}

fn tools() -> Vec<Value> {
	vec![
		json!({"name":"tasks_list","description":"List tasks, optionally filtered by status","inputSchema":{"type":"object","properties":{"status":{"type":"string","enum":["todo","doing","done"]},"data_dir":{"type":"string"}}}}),
		json!({"name":"tasks_search","description":"Search tasks by text","inputSchema":{"type":"object","properties":{"query":{"type":"string"},"data_dir":{"type":"string"}},"required":["query"]}}),
		json!({"name":"tasks_add","description":"Create a task","inputSchema":{"type":"object","properties":{"title":{"type":"string"},"status":{"type":"string"},"priority":{"type":"integer"},"notes":{"type":"string"},"due":{"type":"string","description":"YYYY-MM-DD"},"data_dir":{"type":"string"}},"required":["title"]}}),
		json!({"name":"tasks_done","description":"Mark a task done (id or title)","inputSchema":{"type":"object","properties":{"id":{"type":"string"},"data_dir":{"type":"string"}},"required":["id"]}}),
		json!({"name":"tasks_move","description":"Move a task to a status","inputSchema":{"type":"object","properties":{"id":{"type":"string"},"status":{"type":"string","enum":["todo","doing","done"]},"data_dir":{"type":"string"}},"required":["id","status"]}}),
		json!({"name":"tasks_delete","description":"Delete a task","inputSchema":{"type":"object","properties":{"id":{"type":"string"},"data_dir":{"type":"string"}},"required":["id"]}}),
	]
}
