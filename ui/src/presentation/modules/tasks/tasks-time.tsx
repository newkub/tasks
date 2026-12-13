import { signal, Text, View } from "nsh";
import type { Task, TaskCtx } from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Mono, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import {
	addTimeEntry,
	fmtMins,
	removeTimeEntry,
	timerRunning,
	toggleTimer,
	trackedMins,
} from "../../../domain/tasks-domain";

// ---------------------------------------------------------------------------
// Time tracking — start/stop timer plus manual entries ("30m", "1.5h").
// Accumulated time shows in the detail header and on list rows.
// ---------------------------------------------------------------------------

/// Parse "30", "30m", "1.5h", "2h 15m" into minutes.
export function parseMins(input: string): number | undefined {
	const s = input.trim().toLowerCase();
	if (!s) return undefined;
	let total = 0;
	let matched = false;
	for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|m|min|mins)?/g)) {
		const n = Number(m[1]);
		if (!Number.isFinite(n)) continue;
		matched = true;
		if (m[2] === "h" || m[2] === "hr" || m[2] === "hrs") total += n * 60;
		else if (m[2] === "m" || m[2] === "min" || m[2] === "mins") total += n;
		else total += n; // bare number = minutes
	}
	return matched ? total : undefined;
}

export function TaskTime(props: { ctx: TaskCtx; t: () => Task }) {
	const { ctx, t } = props;
	const draft = signal("");
	const noteDraft = signal("");
	const running = () => timerRunning(t());
	const total = () => trackedMins(t());
	/// Estimate-vs-actual: story points ≈ budget at 1 pt = 60m; variance
	/// reads "over"/"under"/"on track" once any time is logged.
	const estLine = () => {
		const pts = t().points;
		if (!pts) return "";
		const budget = pts * 60;
		const act = total();
		if (!act) return `est ${pts} pts ≈ ${fmtMins(budget)}`;
		const over = act - budget;
		const state =
			over > 0
				? `over ${fmtMins(over)}`
				: over < 0
					? `under ${fmtMins(-over)}`
					: "on track";
		return `est ${pts} pts ≈ ${fmtMins(budget)} · actual ${fmtMins(act)} · ${state}`;
	};
	const add = () => {
		const mins = parseMins(draft());
		if (mins === undefined) return;
		addTimeEntry(ctx, t(), mins, noteDraft());
		draft.set("");
		noteDraft.set("");
	};
	return (
		<Col gap={2} style={{ paddingLeft: 4 }}>
			<Row gap={6}>
				<Text style={{ fontSize: 10, color: C.dim, width: 52 }}>time</Text>
				<Tool
					label={running() ? "■ stop" : "▶ start"}
					active={running()}
					onPress={() => toggleTimer(ctx, t())}
				/>
				<Mono size={11} color={running() ? C.primary : C.muted}>
					{fmtMins(total())}
					{running() ? " · running" : ""}
				</Mono>
				<View style={{ width: 70 }}>
					<Plain
						flex={1}
						value={draft}
						onChange={(v) => draft.set(v)}
						onSubmit={add}
						placeholder="30m / 1.5h"
					/>
				</View>
				<View style={{ width: 80 }}>
					<Plain
						flex={1}
						value={noteDraft}
						onChange={(v) => noteDraft.set(v)}
						placeholder="note…"
					/>
				</View>
				<Btn label="log" small onPress={add} />
			</Row>
			{estLine() ? (
				<View style={{ paddingLeft: 58 }}>
					<Mono size={9} color={C.dim}>
						{estLine()}
					</Mono>
				</View>
			) : null}
			{(t().timeLog ?? []).map((e) => (
				<Row gap={6} style={{ paddingLeft: 58 }}>
					<Mono size={10} color={C.dim} width={52}>
						{e.at.slice(5, 16).replace("T", " ")}
					</Mono>
					<Mono size={10} color={C.muted} width={56}>
						{fmtMins(e.mins)}
					</Mono>
					<Text
						style={{ numberOfLines: 1, flex: 1, fontSize: 10, color: C.dim }}
					>
						{e.note ?? ""}
					</Text>
					<View
						onPress={() => removeTimeEntry(ctx, t(), e.id)}
						style={{ padding: 2 }}
						hoverStyle={{ backgroundColor: C.hover }}
					>
						<Text style={{ fontSize: 10, color: C.dim }}>×</Text>
					</View>
				</Row>
			))}
		</Col>
	);
}
