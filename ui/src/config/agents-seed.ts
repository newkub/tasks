import {
	appData,
	setAppData,
} from "../../../../../packages/app-sdk/src/infra/app-data";
import {
	addSpaceItem,
	spaceItems,
} from "../../../../../packages/app-sdk/src/infra/space-items";
import type { JobPlan } from "../infra/agents-core";
import { setPlan } from "../infra/agents-core";

// ---------------------------------------------------------------------------
// First-run agents demo seed — moved here from apps/desktop's demo-seed.ts so
// the tasks-ui package owns its own demo data (the submodule merge into
// apps/tasks/ui required breaking the desktop reach-back). Other app seeds
// (tasks/docs/assets/design/code) stay shell-side in demo-seed.ts.
// ---------------------------------------------------------------------------

const seeded = (w: string, s: string, i: string) =>
	appData<boolean>(w, s, i, "demo", false)();
const markSeeded = (w: string, s: string, i: string) =>
	setAppData(w, s, i, "demo", true);

export const DEMO_PLANS: [string, JobPlan][] = [
	[
		"Standup summary",
		{
			actions: [
				{
					type: "ai",
					prompt: "Summarize yesterday's git log into 3 standup bullets.",
					system: "Be terse. Output bullets only.",
				},
				{ type: "notify", title: "Standup ready", body: "See run log" },
			],
		},
	],
	[
		"Repo tidy check",
		{
			actions: [
				{ type: "shell", cmd: "git", args: "status --short" },
				{ type: "fs_list", path: "." },
				{ type: "notify", title: "Tidy check done" },
			],
		},
	],
];

export function seedAgents(w: string, s: string, _itemId: string) {
	if (seeded(w, s, "_space")) return;
	const st = spaceItems(w, s)();
	if (st.items.length === 0) {
		for (const [name] of DEMO_PLANS) addSpaceItem(w, s, () => name);
		const items = spaceItems(w, s)().items;
		DEMO_PLANS.forEach(([name, plan], idx) => {
			const id = items[idx]?.id;
			if (!id) return;
			setPlan(w, s, id, plan);
			setAppData(w, s, id, "runs", [
				{
					ts: Date.now() - 3_600_000,
					trigger: "demo",
					status: "done",
					durationMs: 1200,
					summary: `seeded plan "${name}" — press Run to execute`,
				},
			]);
		});
	}
	markSeeded(w, s, "_space");
}
