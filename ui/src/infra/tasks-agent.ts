import { setAppData } from "../../../../../packages/app-sdk/src/infra/app-data";
import { notifyInfo } from "../../../../../packages/app-sdk/src/infra/notify";
import { addSpaceItem, spaceItems } from "../../../../../packages/app-sdk/src/infra/space-items";
import type { Task, TaskCtx } from "../../../../../packages/app-sdk/src/domain/tasks-types";

// ---------------------------------------------------------------------------
// Agent handoff — "assign to agent" mints a job tab in the agents space via
// `addSpaceItem` and seeds its `plan` app-data with an ai action that works
// the task plus a notify action reporting back. The agents executor picks
// the plan up from the same `appdata:<win>:agents:<item>:plan` key it
// already reads for every job tab.
// ---------------------------------------------------------------------------

/// Hand `t` to a fresh agents-space job. Returns the new item id (null on
/// failure — space items only exist once the agents space is mounted).
export function handoffToAgent(ctx: TaskCtx, t: Task): string | null {
	addSpaceItem(ctx.winId, "agents", () => `Task: ${t.text.slice(0, 28)}`);
	const nid = spaceItems(ctx.winId, "agents")().active;
	if (!nid) return null;
	const brief = [
		`Work on this task from Wrikka Tasks: "${t.text}".`,
		t.due ? `Due: ${t.due}.` : "",
		t.priority ? `Priority: ${t.priority}.` : "",
		t.folder ? `Folder: ${t.folder}.` : "",
		(t.assignees ?? []).length
			? `Assignees: ${(t.assignees ?? []).join(", ")}.`
			: "",
		t.desc ? `Notes: ${t.desc}` : "",
	]
		.filter(Boolean)
		.join(" ");
	setAppData(ctx.winId, "agents", nid, "plan", {
		actions: [
			{
				type: "ai",
				prompt: `${brief} Produce a concrete result or plan; keep it short.`,
			},
			{
				type: "notify",
				title: "Agent finished a task",
				body: t.text,
			},
		],
	});
	notifyInfo("Handed to agent", t.text);
	return nid;
}
