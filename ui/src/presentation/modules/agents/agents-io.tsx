import { Clipboard, signal, Text } from "nsh";
import { fsHome, fsWrite } from "../../../../../../../packages/app-sdk/src/infra/fs";
import {
	notifyError,
	notifyInfo,
	notifySuccess,
} from "../../../../../../../packages/app-sdk/src/infra/notify";
import { spaceItems } from "../../../../../../../packages/app-sdk/src/infra/space-items";
import { Btn, C, Col, Hint, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { winState } from "../../../../../../../packages/app-sdk/src/infra/win";
import {
	type AgentAction,
	CONFIG_DEFAULT,
	configOf,
	type JobConfig,
	type JobMeta,
	type JobPlan,
	metaOf,
	planOf,
	runsOf,
	setConfig,
	setMeta,
	setPlan,
} from "../../../infra/agents-core";
import { exportSpaceBackup, importSpaceBackup, runsCsv } from "../../../infra/agents-xspace";

// ---------------------------------------------------------------------------
// Data card — plan/audit/space portability. Export writes JSON/CSV to the
// downloads dir (clipboard fallback, same pattern as content-export.ts);
// Import reads the clipboard, validates the shape and writes plan +
// config + meta back through appData. Space backup/restore round-trips
// every appdata key for this (window, space) via agents-xspace helpers.
// ---------------------------------------------------------------------------

const card = () => ({
	backgroundColor: C.panel,
	borderRadius: 8,
	borderWidth: 1,
	borderColor: C.border,
	padding: 10,
	gap: 6,
});

const heading = () => ({
	fontSize: 10,
	fontWeight: "700" as const,
	letterSpacing: 0.8,
	color: C.dim,
});

const isActions = (v: unknown): v is AgentAction[] =>
	Array.isArray(v) &&
	v.every((a) => a && typeof a === "object" && typeof a.type === "string");

/// Write `text` to <downloads>/<file>; clipboard fallback on fs failure.
/// Returns the one-line status.
async function writeOut(winId: string, file: string, text: string) {
	try {
		const home = await fsHome(winState(winId));
		const dir = home.downloads || home.home;
		if (dir) {
			const path = `${dir}/${file}`;
			await fsWrite(winState(winId), path, text);
			return `→ ${path}`;
		}
	} catch {
		// fs unavailable — clipboard fallback below
	}
	await Clipboard.writeText(text);
	return "→ clipboard";
}

interface PlanFile {
	kind: "wrikka-agent-plan";
	plan: JobPlan;
	config?: Partial<JobConfig>;
	meta?: Partial<JobMeta>;
}

export function DataPanel(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const busy = signal(false);
	const status = signal("");
	const say = (t: string) => {
		status.set(t);
		notifyInfo("Agents data", t);
	};
	const safe = (name: string) => name.replace(/[^\w.-]+/g, "_") || "job";
	const label = () =>
		spaceItems(w, s)().items.find((x) => x.id === i)?.label ?? `job-${i}`;

	const exportPlan = async () => {
		if (busy()) return;
		busy.set(true);
		try {
			const file: PlanFile = {
				kind: "wrikka-agent-plan",
				plan: planOf(w, s, i)(),
				config: { ...configOf(w, s, i)(), lastFired: 0 },
				meta: metaOf(w, s, i)(),
			};
			const where = await writeOut(
				w,
				`agent-plan-${safe(label())}.json`,
				JSON.stringify(file, null, 2),
			);
			say(`plan exported ${where}`);
		} finally {
			busy.set(false);
		}
	};

	const importPlan = async () => {
		if (busy()) return;
		busy.set(true);
		try {
			const raw = await Clipboard.readText();
			const f = JSON.parse(raw ?? "") as Partial<PlanFile>;
			if (
				f?.kind !== "wrikka-agent-plan" ||
				!f.plan ||
				!isActions(f.plan.actions)
			) {
				say("clipboard isn't an agent plan export");
				return;
			}
			setPlan(w, s, i, f.plan);
			if (f.config) {
				setConfig(w, s, i, { ...CONFIG_DEFAULT, ...f.config, lastFired: 0 });
			}
			if (f.meta) setMeta(w, s, i, { ...metaOf(w, s, i)(), ...f.meta });
			say(`plan imported — ${f.plan.actions.length} action(s)`);
			notifySuccess("Plan imported", `${f.plan.actions.length} actions`);
		} catch (e) {
			say(`import failed: ${e instanceof Error ? e.message : e}`);
		} finally {
			busy.set(false);
		}
	};

	const exportCsv = async () => {
		if (busy()) return;
		if (runsOf(w, s, i)().length === 0) {
			say("no runs to export");
			return;
		}
		busy.set(true);
		try {
			const where = await writeOut(
				w,
				`agent-runs-${safe(label())}.csv`,
				runsCsv(w, s, i),
			);
			say(`audit CSV ${where}`);
		} finally {
			busy.set(false);
		}
	};

	const exportBackup = async () => {
		if (busy()) return;
		busy.set(true);
		try {
			const data = await exportSpaceBackup(w, s);
			const where = await writeOut(
				w,
				`agents-backup-${safe(s)}.json`,
				JSON.stringify(data, null, 2),
			);
			say(`space backup ${where} (${Object.keys(data).length} keys)`);
		} finally {
			busy.set(false);
		}
	};

	const importBackup = async () => {
		if (busy()) return;
		busy.set(true);
		try {
			const raw = await Clipboard.readText();
			const data = JSON.parse(raw ?? "") as Record<string, unknown>;
			const n = await importSpaceBackup(w, s, data);
			say(n ? `restored ${n} keys` : "clipboard isn't a space backup");
			if (n) notifySuccess("Space restored", `${n} keys`);
		} catch (e) {
			say(`restore failed: ${e instanceof Error ? e.message : e}`);
			notifyError("Restore failed", String(e));
		} finally {
			busy.set(false);
		}
	};

	return (
		<Col style={card()}>
			<Row style={{ alignItems: "center" }}>
				<Text style={heading()}>DATA</Text>
				<Text style={{ flex: 1 }} />
				{status() ? <Hint text={status()} color={C.dim} /> : null}
			</Row>
			<Row wrap gap={6}>
				<Btn label="Export plan" small onPress={() => void exportPlan()} />
				<Btn label="Import plan" small onPress={() => void importPlan()} />
				<Btn label="Export audit CSV" small onPress={() => void exportCsv()} />
				<Btn label="Backup space" small onPress={() => void exportBackup()} />
				<Btn label="Restore space" small onPress={() => void importBackup()} />
			</Row>
			<Hint text="Plan export = actions + trigger config + meta (JSON). Import reads the clipboard; space backup covers every appdata key in this space." />
		</Col>
	);
}
