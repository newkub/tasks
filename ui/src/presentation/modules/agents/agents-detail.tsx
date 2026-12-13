import { effect, signal, Text, View } from "nsh";
import { spaceItems } from "../../../../../../../packages/app-sdk/src/infra/space-items";
import { Btn, C, Col, Mono, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { useWin } from "../../../../../../../packages/app-sdk/src/infra/win";
import { ApproveModal } from "./agents-approve";
import { AgentChat } from "./agents-chat";
import {
	configOf,
	estTokens,
	jobOf,
	metaOf,
	PERM_DEFS,
	parallelCap,
	planOf,
	runningCount,
	setJob,
	stamp,
} from "../../../infra/agents-core";
import { AgentPanels } from "./agents-detail-body";
import { executeJob } from "../../../infra/agents-exec";
import { PlanProgress } from "./agents-progress";
import { StatusChip } from "./agents-status-chip";
import { gatedActions } from "../../../infra/agents-triggers";
import { handoffRunToChat } from "../../../infra/agents-xspace";

/// Agents space detail pane — the selected job's run surface: step
/// checklist, status badge, live log, permissions gate, schedule,
/// templates, diff and artifacts. "Run" walks the steps on a timer; at
/// most MAX_PARALLEL jobs run at once across tabs (module signal set).
export function AgentDetail(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const job = jobOf(w, s, i);
	const meta = metaOf(w, s, i);
	const running = () => job().status === "running";
	const granted = () => PERM_DEFS.some((p) => meta().perms[p.key]);
	const missing = () =>
		PERM_DEFS.filter((p) => !meta().perms[p.key])
			.map((p) => p.label)
			.join(", ");
	// Per-plan concurrency: meta.maxParallel overrides the global cap.
	const cap = () => parallelCap(meta());
	const slotsFull = () => !running() && runningCount() >= cap();
	const label = () =>
		spaceItems(w, s)().items.find((x) => x.id === i)?.label ?? "job";
	const win = useWin();
	const plan = planOf(w, s, i);
	const apprOpen = signal(false);
	// Telegram-style split: "run" is the job's ops surface, "chat" is the
	// DM with the agent's persona (agents-chat.tsx).
	const tab = signal<"run" | "chat">("run");
	const run = () => {
		if (running() || slotsFull() || !granted()) return;
		if (plan().actions.length === 0) {
			const j = job();
			setJob(w, s, i, {
				...j,
				log: [...j.log.slice(-60), `${stamp()} no actions — add some below`],
			});
			return;
		}
		// allowGlobs-covered actions don't need the modal — same rule the
		// trigger engine applies (agents-triggers.gatedActions).
		const gated = gatedActions(configOf(w, s, i)(), plan().actions).length > 0;
		if (gated && !configOf(w, s, i)().auto) apprOpen.set(true);
		else void executeJob(win, w, s, i, label(), "manual");
	};
	// In-app notify: on a done transition flash the badge and raise a toast
	// row (no OS notification API in this runtime).
	const toast = signal("");
	const flash = signal(false);
	let prev = job().status;
	effect(() => {
		const st = job().status;
		if ((st === "done" || st === "warn") && prev !== st) {
			toast.set(
				st === "warn"
					? `${label()} finished with warnings`
					: `${label()} finished`,
			);
			flash.set(true);
			setTimeout(() => flash.set(false), 1400);
			setTimeout(() => toast.set(""), 3600);
		}
		prev = st;
	});
	// Auto re-run: when a run finishes and the toggle is on, re-trigger run()
	// after the configured interval; any state change clears the pending one.
	let rerun: ReturnType<typeof setTimeout> | undefined;
	effect(() => {
		const j = job();
		const m = meta();
		if (rerun) {
			clearTimeout(rerun);
			rerun = undefined;
		}
		if (j.status === "done" && m.autoRun)
			rerun = setTimeout(() => run(), Math.max(5, m.interval) * 1000);
	});
	const statusColor = () =>
		job().status === "done"
			? flash()
				? C.warning
				: C.ok
			: job().status === "warn"
				? C.warning
				: job().status === "error"
					? C.danger
					: running()
						? C.warning
						: C.dim;
	const gateHint = () => {
		if (slotsFull())
			return `parallel limit — ${cap()} job${cap() === 1 ? "" : "s"} already running`;
		if (!granted()) return `grant a permission to run — missing: ${missing()}`;
		if (running() && job().paused)
			return "paused between steps — Resume to continue";
		if (running() && meta().autoRun)
			return `auto re-run every ${meta().interval}s`;
		return "";
	};
	const togglePause = () =>
		setJob(w, s, i, { ...job(), paused: !job().paused });
	return (
		<Col style={{ flex: 1, minHeight: 0 }}>
			{toast() ? (
				<Row
					style={{
						paddingHorizontal: 12,
						paddingVertical: 6,
						backgroundColor: `${C.ok}22`,
						borderBottomWidth: 1,
						borderBottomColor: C.border,
						gap: 6,
					}}
				>
					<Text style={{ fontSize: 11, color: C.ok }}>✓</Text>
					<Text style={{ fontSize: 11, color: C.fg }}>{toast()}</Text>
				</Row>
			) : null}
			<Row
				style={{
					padding: 12,
					gap: 10,
					alignItems: "center",
					flexWrap: "wrap",
					borderBottomWidth: 1,
					borderBottomColor: C.border,
				}}
			>
				<StatusChip job={job} color={statusColor} flash={flash} />
				<Mono size={10} color={C.dim}>
					{job().tokens != null
						? `${job().tokens} tok`
						: `~${estTokens(job())} tok`}
				</Mono>
				{job().verdict ? (
					<Text
						style={{
							fontSize: 10,
							fontFamily: "monospace",
							color: job().status === "warn" ? C.warning : C.dim,
							numberOfLines: 1,
						}}
					>
						⚖ {job().verdict}
					</Text>
				) : null}
				<View style={{ flex: 1 }} />
				<Btn
					label="→Chat"
					small
					onPress={() => void handoffRunToChat(w, s, i, label())}
				/>
				{running() ? (
					<Btn
						label={job().paused ? "Resume" : "Pause"}
						small
						onPress={togglePause}
					/>
				) : null}
				<Btn
					label={
						running() ? "Running…" : job().status === "idle" ? "Run" : "Re-run"
					}
					primary={!running()}
					disabled={slotsFull() || !granted()}
					onPress={run}
				/>
			</Row>
			{gateHint() ? (
				<Row style={{ paddingHorizontal: 12, paddingBottom: 6 }}>
					<Text style={{ fontSize: 10, color: C.warning }}>{gateHint()}</Text>
				</Row>
			) : null}
			<Row
				style={{
					paddingHorizontal: 12,
					paddingTop: 6,
					gap: 4,
					borderBottomWidth: 1,
					borderBottomColor: C.border,
				}}
			>
				{(["run", "chat"] as const).map((t) => (
					<Btn
						label={t === "run" ? "⚙ Run" : "✉ Chat"}
						small
						primary={tab() === t}
						onPress={() => tab.set(t)}
					/>
				))}
			</Row>
			{tab() === "chat" ? (
				<AgentChat winId={w} space={s} itemId={i} />
			) : (
				<>
					<PlanProgress job={job} actions={() => plan().actions} />
					<AgentPanels winId={w} space={s} itemId={i} job={job} />
				</>
			)}
			<ApproveModal
				open={apprOpen}
				close={() => apprOpen.set(false)}
				win={win}
				w={w}
				s={s}
				i={i}
				name={label()}
				onApprove={() => void executeJob(win, w, s, i, label(), "manual")}
			/>
		</Col>
	);
}
