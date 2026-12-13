import { signal, Text, View } from "nsh";
import { Checkbox } from "nsh/base";
import { spaceItems } from "../../../../../../../packages/app-sdk/src/infra/space-items";
import { Btn, C, Col, Hint, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import {
	configOf,
	type JobConfig,
	setConfig,
	type TriggerMode,
} from "../../../infra/agents-core";
import { RunOptions } from "./agents-runopts";
import { TriggerStatus } from "./agents-trigger-status";
import { parseCron } from "../../../shared/agents-util";
import { WatchPick } from "./agents-watchpick";

// ---------------------------------------------------------------------------
// Trigger card — how the job fires (manual / schedule interval / daily
// HH:MM / cron / fs.watch / on_done chain / webhook poll) plus the
// auto-approve bypass. All edits persist to the job's `config` appData
// record; agents-triggers.ts + agents-engine.ts + agents-exec.ts consume
// it. Retry/expect/dry-run/budget/allowGlobs live in agents-runopts.tsx.
// ---------------------------------------------------------------------------

const MODES: TriggerMode[] = [
	"manual",
	"schedule",
	"watch",
	"on_done",
	"webhook",
];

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

function NumField(props: {
	value: () => string;
	onChange: (v: string) => void;
	placeholder: string;
	width?: number;
}) {
	return (
		<Plain
			width={props.width ?? 64}
			value={props.value}
			onChange={props.onChange}
			placeholder={props.placeholder}
		/>
	);
}

export function TriggerPanel(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const cfg = configOf(w, s, i);
	const patch = (p: Partial<JobConfig>) =>
		setConfig(w, s, i, { ...cfg(), ...p });
	// Text fields commit parsed numbers on change; the signal is the
	// field's own so typing "12" doesn't fight the stored value.
	const every = signal(String(cfg().everyMin || ""));
	const commitEvery = (v: string) => {
		every.set(v);
		const n = Math.floor(Number(v));
		if (v.trim() === "") patch({ everyMin: 0 });
		else if (Number.isFinite(n) && n >= 1 && n <= 10080) patch({ everyMin: n });
	};
	const siblings = () => spaceItems(w, s)().items.filter((x) => x.id !== i);
	// fs.watch bind UI — the Browse button opens a real directory picker
	// (agents-watchpick.tsx) that writes the picked path into watchPath.
	const pickOpen = signal(false);
	// Cron commits through parseCron into everyMin/dailyAt; the raw expr
	// stays on cfg.cron for display. Unsupported shapes keep the text but
	// don't touch the schedule knobs.
	const commitCron = (v: string) => {
		patch({ cron: v });
		const p = parseCron(v);
		if (p) patch({ everyMin: p.everyMin, dailyAt: p.dailyAt });
	};
	return (
		<Col style={card()}>
			<Row style={{ alignItems: "center" }}>
				<Text style={heading()}>TRIGGER</Text>
				<View style={{ flex: 1 }} />
				<Each of={MODES} key={(m) => m}>
					{(m) => (
						<Tool
							label={m()}
							active={cfg().mode === m()}
							onPress={() => patch({ mode: m() })}
						/>
					)}
				</Each>
			</Row>
			{cfg().mode === "schedule" ? (
				<Col gap={6}>
					<Row wrap gap={10} style={{ alignItems: "center" }}>
						<Text style={{ fontSize: 10, color: C.dim }}>every</Text>
						<NumField
							width={56}
							value={() => every()}
							onChange={commitEvery}
							placeholder="min"
						/>
						<Text style={{ fontSize: 10, color: C.dim }}>
							min — or daily at
						</Text>
						<Plain
							width={64}
							value={() => cfg().dailyAt}
							onChange={(v) => patch({ dailyAt: v })}
							placeholder="HH:MM"
						/>
					</Row>
					<Row wrap gap={10} style={{ alignItems: "center" }}>
						<Text style={{ fontSize: 10, color: C.dim }}>cron</Text>
						<Plain
							flex={1}
							value={() => cfg().cron}
							onChange={commitCron}
							placeholder="min hour dom mon dow — e.g. */15 * * * *"
						/>
					</Row>
					<Hint text="interval wins when both set; cron parses into interval/daily (weekday → weekly approx); first fire arms one interval out." />
				</Col>
			) : null}
			{cfg().mode === "watch" ? (
				<Col gap={6}>
					<Row gap={6}>
						<Plain
							flex={1}
							value={() => cfg().watchPath}
							onChange={(v) => patch({ watchPath: v })}
							placeholder="directory to watch — e.g. D:/downloads"
						/>
						<Btn label="Browse…" small onPress={() => pickOpen.set(true)} />
					</Row>
					<Row gap={6}>
						<Plain
							flex={1}
							value={() => cfg().watchPattern}
							onChange={(v) => patch({ watchPattern: v })}
							placeholder="file pattern — *.zip (* ? ok, empty = any)"
						/>
					</Row>
					<Plain
						value={() => cfg().watchGrep}
						onChange={(v) => patch({ watchGrep: v })}
						placeholder="content regex — fire only when the changed file matches (empty = any)"
					/>
					<Hint text="fs.watch on the path; fires when an event's file matches the pattern and (if set) its content matches the regex (debounced 15s)." />
				</Col>
			) : null}
			{cfg().mode === "on_done" ? (
				<Col gap={6}>
					<Row wrap gap={6}>
						<Text style={{ fontSize: 10, color: C.dim }}>run after</Text>
						<Each of={siblings()} key={(x) => x.id}>
							{(x) => (
								<Tool
									label={x().label}
									active={cfg().after === x().id}
									onPress={() =>
										patch({ after: cfg().after === x().id ? "" : x().id })
									}
								/>
							)}
						</Each>
					</Row>
					{cfg().after === "" ? (
						<Hint text="Pick the job that must finish (done/warn) before this one fires." />
					) : null}
				</Col>
			) : null}
			{cfg().mode === "webhook" ? (
				<Col gap={6}>
					<Plain
						value={() => cfg().webhookUrl ?? ""}
						onChange={(v) => patch({ webhookUrl: v })}
						placeholder="https://… — polled every 30s, fires when the body changes"
					/>
					<Hint text="No inbound HTTP in this runtime — the engine polls the URL and fires on content change (first poll only arms)." />
				</Col>
			) : null}
			<Row wrap gap={14} style={{ alignItems: "center" }}>
				<Row style={{ gap: 6 }}>
					<Checkbox
						checked={cfg().auto}
						onChange={(e) => patch({ auto: e.checked })}
					/>
					<Text style={{ fontSize: 10, color: C.dim }}>
						auto-approve gated actions (unattended runs)
					</Text>
				</Row>
			</Row>
			<RunOptions winId={w} space={s} itemId={i} />
			<TriggerStatus winId={w} space={s} itemId={i} />
			{pickOpen() ? (
				<WatchPick
					winId={w}
					initial={cfg().watchPath}
					onPick={(p) => {
						patch({ watchPath: p });
						pickOpen.set(false);
					}}
					onClose={() => pickOpen.set(false)}
				/>
			) : null}
		</Col>
	);
}
