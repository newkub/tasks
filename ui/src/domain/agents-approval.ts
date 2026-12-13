import type { AgentAction } from "../infra/agents-core";

// ---------------------------------------------------------------------------
// Approval helpers — which actions gate on the approval modal, the
// one-line-per-action summary it shows, and the permission buckets the
// trigger engine checks before firing unattended jobs.
// ---------------------------------------------------------------------------

/// Actions that mutate state or spawn processes — these gate on the
/// approval modal before `executeJob` runs them (unless config.auto or a
/// matching `allowGlobs` entry — see agents-util.autoAllowed).
export const needsApproval = (a: AgentAction) =>
	a.type === "shell" ||
	a.type === "fs_write" ||
	a.type === "fs_remove" ||
	a.type === "task_create" ||
	a.type === "doc_write" ||
	a.type === "term_write";

export const actionLine = (a: AgentAction): string => {
	switch (a.type) {
		case "shell":
			return `$ ${a.cmd}${a.args ? ` ${a.args}` : ""}`;
		case "ai":
			return `ai: ${a.prompt.slice(0, 60)}`;
		case "http":
			return `${(a.method ?? "GET").toUpperCase() || "GET"} ${a.url}`;
		case "fs_read":
		case "fs_list":
		case "fs_remove":
			return `${a.type} ${a.path}`;
		case "fs_write":
			return `write ${a.path}`;
		case "memory_get":
		case "memory_set":
			return `${a.type} ${a.key}`;
		case "notify":
			return `notify "${a.title}"`;
		case "agent_run":
			return `run → ${a.job}`;
		case "task_create":
			return `task_create "${a.text.slice(0, 50)}"`;
		case "doc_write":
			return `doc_write "${(a.title || a.text).slice(0, 50)}"`;
		case "term_read":
			return `term_read ${a.session}`;
		case "term_write":
			return `term_write ${a.session} "${a.data.slice(0, 40)}"`;
	}
};

/// One-line-per-action summary for the approval modal.
export const approvalSummary = (actions: AgentAction[]) =>
	actions.filter(needsApproval).map(actionLine).join("\n");

/// Permissions an action type requires — the trigger engine checks these
/// before firing so unattended jobs fail fast with a clear notify.
export const permsFor = (a: AgentAction): ("fs" | "net" | "shell")[] => {
	switch (a.type) {
		case "shell":
			return ["shell"];
		case "ai":
		case "http":
			return ["net"];
		case "fs_read":
		case "fs_list":
		case "fs_write":
		case "fs_remove":
			return ["fs"];
		case "term_write":
			return ["shell"];
		default:
			return [];
	}
};
