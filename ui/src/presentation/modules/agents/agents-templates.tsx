import { Text } from "nsh";
import { addSpaceItem, spaceItems } from "../../../../../../../packages/app-sdk/src/infra/space-items";
import { Btn, C, Col, Hint, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import {
	CONFIG_DEFAULT,
	configOf,
	type JobPlan,
	type JobTemplate,
	metaOf,
	planOf,
	setConfig,
	setMeta,
	setPlan,
	setTemplates,
	templatesOf,
	uid,
} from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Templates — the gallery card in the Permissions panel. Builtin presets
// (BUILTIN_TEMPLATES) plus user templates saved from a configured job.
// A template may carry a full plan + config snapshot; "Use" restores
// actions, trigger knobs and permissions onto a fresh job tab.
// ---------------------------------------------------------------------------

const card = () => ({
	backgroundColor: C.panel,
	borderRadius: 8,
	borderWidth: 1,
	borderColor: C.border,
	padding: 10,
	gap: 8,
});

const heading = () => ({
	fontSize: 10,
	fontWeight: "700" as const,
	letterSpacing: 0.8,
	color: C.dim,
});

/// Builtin gallery — read-only presets; "Use" clones into a new job.
export const BUILTIN_TEMPLATES: JobTemplate[] = [
	{
		id: "builtin-standup",
		name: "Standup digest",
		perms: { fs: false, net: true, shell: false },
		interval: 0,
		plan: {
			actions: [
				{
					type: "ai",
					prompt:
						"Summarize what changed since yesterday into 3 standup bullets.",
					system: "Be terse. Output bullets only.",
				},
				{ type: "notify", title: "Standup ready" },
			],
		},
	},
	{
		id: "builtin-repotidy",
		name: "Repo tidy check",
		perms: { fs: true, net: false, shell: true },
		interval: 0,
		plan: {
			actions: [
				{ type: "shell", cmd: "git", args: "status --short" },
				{ type: "fs_list", path: "." },
				{ type: "notify", title: "Tidy check done" },
			],
		},
	},
	{
		id: "builtin-webhook",
		name: "Webhook → summary",
		perms: { fs: false, net: true, shell: false },
		interval: 0,
		config: { ...CONFIG_DEFAULT, mode: "webhook" },
		plan: {
			actions: [
				{
					type: "ai",
					prompt:
						"A webhook payload changed — summarize what it likely means in one paragraph.",
				},
				{ type: "notify", title: "Webhook fired" },
			],
		},
	},
];

const copyPlan = (p: JobPlan): JobPlan => ({
	actions: p.actions.map((a) => ({ ...a }) as JobPlan["actions"][number]),
	versions: p.versions?.map((v) => ({
		ts: v.ts,
		actions: v.actions.map((a) => ({ ...a }) as JobPlan["actions"][number]),
	})),
});

/// Save the current job (permissions + schedule + plan + trigger config)
/// as a user template on the space's "_tpl" record.
function saveCurrent(w: string, s: string, i: string, label: string) {
	const m = metaOf(w, s, i)();
	const cfg = configOf(w, s, i)();
	const plan = planOf(w, s, i)();
	const t: JobTemplate = {
		id: uid(),
		name: `${label} template`,
		perms: { ...m.perms },
		interval: m.interval,
		plan: copyPlan(plan),
		// lastFired is runtime state — a template always re-arms.
		config: { ...cfg, lastFired: 0 },
	};
	setTemplates(w, s, [...templatesOf(w, s)(), t]);
}

/// Clone a template into a fresh job tab: meta + plan + config snapshot.
function useTemplate(w: string, s: string, t: JobTemplate) {
	addSpaceItem(w, s, () => t.name);
	const nid = spaceItems(w, s)().active;
	if (!nid) return;
	setMeta(w, s, nid, {
		perms: { ...t.perms },
		interval: t.interval,
		autoRun: false,
	});
	if (t.plan) setPlan(w, s, nid, copyPlan(t.plan));
	if (t.config) {
		const cur = configOf(w, s, nid)();
		setConfig(w, s, nid, { ...cur, ...t.config, lastFired: 0 });
	}
}

const tplName = (t: JobTemplate) =>
	[`${t.plan?.actions.length ?? 0} act`, t.interval > 0 ? `${t.interval}s` : ""]
		.filter(Boolean)
		.join(" · ");

export function TemplatesRow(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const tpls = templatesOf(w, s);
	const itemLabel = () =>
		spaceItems(w, s)().items.find((x) => x.id === i)?.label ?? "job";
	const del = (id: string) =>
		setTemplates(
			w,
			s,
			tpls().filter((t) => t.id !== id),
		);
	const tplRow = (t: JobTemplate, builtin: boolean) => (
		<Row style={{ gap: 8, alignItems: "center" }}>
			<Text
				style={{
					flex: 1,
					minWidth: 0,
					numberOfLines: 1,
					fontSize: 11,
					color: C.muted,
				}}
			>
				{t.name}
				{tplName(t) ? ` · ${tplName(t)}` : ""}
				{builtin ? " · builtin" : ""}
			</Text>
			<Btn label="Use" small primary onPress={() => useTemplate(w, s, t)} />
			{builtin ? null : <Btn label="×" small onPress={() => del(t.id)} />}
		</Row>
	);
	return (
		<Col style={card()}>
			<Row style={{ alignItems: "center" }}>
				<Text style={heading()}>TEMPLATES</Text>
				<Text style={{ flex: 1 }} />
				<Btn
					label={`Save "${itemLabel()}"`}
					small
					onPress={() => saveCurrent(w, s, i, itemLabel())}
				/>
			</Row>
			<Each of={BUILTIN_TEMPLATES} key={(t) => t.id}>
				{(t) => tplRow(t(), true)}
			</Each>
			<Each of={tpls()} key={(t) => t.id}>
				{(t) => tplRow(t(), false)}
			</Each>
			{tpls().length === 0 ? (
				<Hint text="No saved templates — Save stores this job's plan + trigger config." />
			) : null}
			<Hint text="Use clones the template (plan + trigger config + permissions) into a new job tab." />
		</Col>
	);
}
