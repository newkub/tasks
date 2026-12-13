import { Text } from "nsh";
import { Btn, C, Col, Hint, Mono, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import {
	type AgentAction,
	type JobPlan,
	planOf,
	setPlan,
	VERSIONS_CAP,
} from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Plan versions — named point-in-time snapshots of the action list,
// stored on `plan.versions` (newest first, capped at VERSIONS_CAP).
// "Snapshot" deep-copies the current actions; "Restore" puts a version's
// actions back (the version list itself is kept so restores stay
// undoable). PlanEditor calls snapshotPlan() before risky edits.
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

const copyActions = (actions: AgentAction[]): AgentAction[] =>
	actions.map((a) => ({ ...a }) as AgentAction);

/// Push a snapshot of the current actions onto plan.versions (cap kept).
export function snapshotPlan(w: string, s: string, i: string) {
	const plan = planOf(w, s, i)();
	if (plan.actions.length === 0) return;
	const versions = [
		{ ts: Date.now(), actions: copyActions(plan.actions) },
		...(plan.versions ?? []),
	].slice(0, VERSIONS_CAP);
	setPlan(w, s, i, { ...plan, versions });
}

const fmtTs = (ts: number) => new Date(ts).toLocaleString();

export function VersionsPanel(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const plan = planOf(w, s, i);
	const versions = () => plan().versions ?? [];
	const restore = (idx: number) => {
		const v = versions()[idx];
		if (!v) return;
		const cur: JobPlan = plan();
		// Keep the version list — restoring shouldn't erase history.
		setPlan(w, s, i, { ...cur, actions: copyActions(v.actions) });
	};
	const drop = (idx: number) => {
		const cur: JobPlan = plan();
		setPlan(w, s, i, {
			...cur,
			versions: versions().filter((_, n) => n !== idx),
		});
	};
	return (
		<Col style={card()}>
			<Row style={{ alignItems: "center" }}>
				<Text style={heading()}>VERSIONS · {versions().length}</Text>
				<Text style={{ flex: 1 }} />
				<Btn
					label="Snapshot"
					small
					disabled={plan().actions.length === 0}
					onPress={() => snapshotPlan(w, s, i)}
				/>
			</Row>
			{versions().length === 0 ? (
				<Hint text="No snapshots yet — Snapshot saves the current actions (cap 12)." />
			) : (
				<Each of={versions()} key={(v) => v.ts}>
					{(v) => {
						const idx = () => versions().indexOf(v());
						return (
							<Row gap={8} style={{ alignItems: "center" }}>
								<Mono size={9} color={C.dim} width={130}>
									{fmtTs(v().ts)}
								</Mono>
								<Text style={{ flex: 1, fontSize: 10, color: C.muted }}>
									{v().actions.length} action(s)
								</Text>
								<Btn label="Restore" small onPress={() => restore(idx())} />
								<Btn label="×" small onPress={() => drop(idx())} />
							</Row>
						);
					}}
				</Each>
			)}
		</Col>
	);
}
