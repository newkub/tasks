import { Text, View } from "nsh";
import { spaceItems } from "../../../../../../../packages/app-sdk/src/infra/space-items";
import { Btn, C, Col, Hint, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { useWin } from "../../../../../../../packages/app-sdk/src/infra/win";
import { ActionFields } from "./agents-action-fields";
import { needsApproval } from "../../../domain/agents-approval";
import { type AgentAction, jobOf, planOf, setPlan } from "../../../infra/agents-core";
import { executeJob } from "../../../infra/agents-exec";
import { snapshotPlan } from "./agents-versions";

// ---------------------------------------------------------------------------
// Plan editor — the ordered action list a job executes. Each action is a
// card: a type cycler plus the fields that type needs (rendered by
// agents-action-fields.tsx). `shell`/`fs_write`/`fs_remove` actions are
// approval-gated at run time unless the job config marks them `auto`.
// ---------------------------------------------------------------------------

const TYPE_ORDER: AgentAction["type"][] = [
	"shell",
	"ai",
	"http",
	"fs_read",
	"fs_write",
	"fs_remove",
	"fs_list",
	"memory_get",
	"memory_set",
	"notify",
	"agent_run",
	"task_create",
	"doc_write",
	"term_read",
	"term_write",
];

const blank = (t: AgentAction["type"]): AgentAction => {
	switch (t) {
		case "shell":
			return { type: "shell", cmd: "" };
		case "ai":
			return { type: "ai", prompt: "" };
		case "http":
			return { type: "http", url: "" };
		case "fs_read":
			return { type: "fs_read", path: "" };
		case "fs_write":
			return { type: "fs_write", path: "", content: "" };
		case "fs_remove":
			return { type: "fs_remove", path: "" };
		case "fs_list":
			return { type: "fs_list", path: "" };
		case "memory_get":
			return { type: "memory_get", key: "" };
		case "memory_set":
			return { type: "memory_set", key: "", value: "" };
		case "notify":
			return { type: "notify", title: "" };
		case "agent_run":
			return { type: "agent_run", job: "" };
		case "task_create":
			return { type: "task_create", text: "" };
		case "doc_write":
			return { type: "doc_write", text: "" };
		case "term_read":
			return { type: "term_read", session: "" };
		case "term_write":
			return { type: "term_write", session: "", data: "" };
		default:
			return { type: "notify", title: "" };
	}
};

// The 🔒 badge mirrors agents-approval.needsApproval so gated types
// (shell/fs_write/fs_remove/task_create/doc_write/term_write) read the
// same in the editor as they do in the approval modal.
const needsGate = (t: AgentAction["type"]) => needsApproval(blank(t));

export function PlanEditor(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const plan = planOf(w, s, i);
	const acts = () => plan().actions;
	// Merge, don't replace — plan.versions (and any future fields) must
	// survive action edits.
	const setActs = (next: AgentAction[]) =>
		setPlan(w, s, i, { ...plan(), actions: next });
	// Step retry — re-run the plan starting at this action (state before
	// it is whatever memory/env the earlier steps left behind).
	const win = useWin();
	const label = () =>
		spaceItems(w, s)().items.find((x) => x.id === i)?.label ?? "job";
	const retryStep = (idx: number) => {
		if (jobOf(w, s, i)().status === "running") return;
		void executeJob(win, w, s, i, label(), "manual:step", idx);
	};
	const patch = (idx: number, p: Record<string, unknown>) =>
		setActs(
			acts().map((a, n) => (n === idx ? ({ ...a, ...p } as AgentAction) : a)),
		);
	const cycle = (idx: number) => {
		const a = acts()[idx];
		const next =
			TYPE_ORDER[(TYPE_ORDER.indexOf(a.type) + 1) % TYPE_ORDER.length];
		setActs(acts().map((x, n) => (n === idx ? blank(next) : x)));
	};
	const add = (t: AgentAction["type"]) => setActs([...acts(), blank(t)]);
	// Deleting an action is destructive — snapshot first so VersionsPanel
	// can restore it (the comment in agents-versions.tsx promises this).
	const remove = (idx: number) => {
		if (acts().length > 1) snapshotPlan(w, s, i);
		setActs(acts().filter((_, n) => n !== idx));
	};

	return (
		<Col
			style={{
				backgroundColor: C.panel,
				borderRadius: 8,
				borderWidth: 1,
				borderColor: C.border,
				padding: 10,
				gap: 8,
			}}
		>
			<Row style={{ alignItems: "center" }}>
				<Text
					style={{
						fontSize: 10,
						fontWeight: "700",
						letterSpacing: 0.8,
						color: C.dim,
					}}
				>
					ACTIONS · {acts().length}
				</Text>
				<View style={{ flex: 1 }} />
				<Each of={TYPE_ORDER} key={(t) => t}>
					{(t) => <Tool label={`+${t()}`} onPress={() => add(t())} />}
				</Each>
			</Row>
			{acts().length === 0 ? (
				<Hint text="No actions — add one above, then Run executes them in order." />
			) : null}
			<Each of={acts()} key="index">
				{(a, idx) => (
					<ActionCard
						idx={idx}
						a={a}
						onCycle={() => cycle(idx())}
						onPatch={(p) => patch(idx(), p)}
						onRemove={() => remove(idx())}
						onRetry={() => retryStep(idx())}
					/>
				)}
			</Each>
		</Col>
	);
}

function ActionCard(props: {
	idx: () => number;
	a: () => AgentAction;
	onCycle: () => void;
	onPatch: (p: Record<string, unknown>) => void;
	onRemove: () => void;
	onRetry: () => void;
}) {
	const a = props.a;
	const t = () => a().type;
	const str = (k: string) => () =>
		String((a() as Record<string, unknown>)[k] ?? "");
	const set = (k: string) => (v: string) => props.onPatch({ [k]: v });
	return (
		<Col
			style={{
				borderWidth: 1,
				borderColor: C.border,
				borderRadius: 6,
				padding: 8,
				gap: 6,
			}}
		>
			<Row style={{ alignItems: "center", gap: 6 }}>
				<Text style={{ fontSize: 10, color: C.dim }}>#{props.idx() + 1}</Text>
				<Tool
					label={`${t()}${needsGate(t()) ? " 🔒" : ""}`}
					onPress={props.onCycle}
				/>
				<View style={{ flex: 1 }} />
				<Tool label="↻" onPress={props.onRetry} />
				<Btn label="×" small onPress={props.onRemove} />
			</Row>
			<ActionFields a={a} f={{ str, set, patch: props.onPatch }} />
		</Col>
	);
}
