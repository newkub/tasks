import { signal, Text, View } from "nsh";
import { appById } from "../../../../../../../packages/app-sdk/src/config/registry";
import { spaceItems } from "../../../../../../../packages/app-sdk/src/infra/space-items";
import { statusColor } from "../../../../../../../packages/app-sdk/src/shared/status";
import { Btn, C, Col, Hint, Mono, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { type RunRec, runsOf, setRuns } from "../../../infra/agents-core";
import { RunDetail } from "./agents-run-detail";
import { type TriggerKind, triggerKind } from "../../../domain/agents-trigger-meta";
import { healthOf } from "../../../shared/agents-util";

// ---------------------------------------------------------------------------
// Activity card — the append-only run audit. Two scopes: "job" (this
// item's runs, with Clear) and "all" (every bot in the space, merged and
// sorted by time). Status chips filter done/warn/error; in "all" scope a
// second chip row filters by bot. Pressing a row expands the run detail
// captured at execute time: the plan's action lines plus the output tail
// (records written before P3 detail capture show a placeholder).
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

/// Audit trigger-source colors — auto triggers get distinct hues so a
/// scheduled/watch/chain run reads differently from a manual one.
/// Read at render time so semantic entries follow the theme.
const kindColor = (kind: TriggerKind) =>
	kind === "schedule"
		? (appById("agents")?.accent ?? C.primary)
		: kind === "watch"
			? (appById("chat")?.accent ?? C.info)
			: kind === "on_done"
				? C.ok
				: kind === "webhook"
					? C.warning
					: C.dim;

const fmtDur = (ms: number) =>
	ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
const fmtTs = (ts: number) => new Date(ts).toLocaleString();

type Scope = "job" | "all";
type StatusF = "all" | "done" | "warn" | "error";
const STATUS_CHIPS: StatusF[] = ["all", "done", "warn", "error"];
const ROW_CAP = 60;

interface AuditRow extends RunRec {
	key: string;
	itemId: string;
	bot: string;
}

export function ActivityPanel(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const accent = () => appById("agents")?.accent ?? C.primary;
	const scope = signal<Scope>("job");
	const statusF = signal<StatusF>("all");
	const botF = signal<string>("all");
	const openKey = signal<string | null>(null);
	const bots = () => spaceItems(w, s)().items;
	const labelOf = (id: string) =>
		bots().find((x) => x.id === id)?.label ?? "job";
	const sources = () =>
		scope() === "all"
			? bots().map((b) => ({ id: b.id, label: b.label }))
			: [{ id: i, label: labelOf(i) }];
	const rows = (): AuditRow[] => {
		const out: AuditRow[] = [];
		for (const b of sources()) {
			runsOf(w, s, b.id)().forEach((r, n) => {
				out.push({ ...r, key: `${b.id}:${n}`, itemId: b.id, bot: b.label });
			});
		}
		return out
			.sort((a, b) => b.ts - a.ts)
			.filter((r) => statusF() === "all" || r.status === statusF())
			.filter((r) => botF() === "all" || r.itemId === botF())
			.slice(0, ROW_CAP);
	};
	// Metrics — success rate + avg duration over every run in scope
	// (unfiltered by the status/bot chips; healthOf skips nothing).
	const health = () => {
		const all: RunRec[] = [];
		for (const b of sources()) all.push(...runsOf(w, s, b.id)());
		return healthOf(all);
	};
	const clear = () => {
		for (const b of sources()) setRuns(w, s, b.id, []);
		openKey.set(null);
	};
	return (
		<Col style={card()}>
			<Row style={{ alignItems: "center" }}>
				<Text style={heading()}>
					ACTIVITY · {rows().length}
					{scope() === "all" ? " ALL" : ""}
				</Text>
				<View style={{ flex: 1 }} />
				<Tool
					label="job"
					active={scope() === "job"}
					onPress={() => {
						scope.set("job");
						botF.set("all");
					}}
				/>
				<Tool
					label="all bots"
					active={scope() === "all"}
					onPress={() => scope.set("all")}
				/>
				<Hint
					text={
						health().rate < 0
							? "append-only run audit (cap 100/job)"
							: `health ${health().rate}% ok · avg ${fmtDur(health().avgMs)} · ${health().runs} runs` +
								(health().avgTok > 0 ? ` · ~${health().avgTok} tok/run` : "") +
								(health().errors > 0 ? ` · ${health().errors} err` : "")
					}
				/>
				{rows().length > 0 ? <Btn label="Clear" small onPress={clear} /> : null}
			</Row>
			<Row wrap gap={4} style={{ alignItems: "center" }}>
				<Each of={STATUS_CHIPS} key={(f) => f}>
					{(f) => (
						<Tool
							label={f()}
							active={statusF() === f()}
							onPress={() => statusF.set(f())}
						/>
					)}
				</Each>
				{scope() === "all" ? (
					<>
						<Text style={{ fontSize: 9, color: C.dim }}>·</Text>
						<Tool
							label="all bots"
							active={botF() === "all"}
							onPress={() => botF.set("all")}
						/>
						<Each of={bots()} key={(b) => b.id}>
							{(b) => (
								<Tool
									label={b().label}
									active={botF() === b().id}
									onPress={() => botF.set(b().id)}
								/>
							)}
						</Each>
					</>
				) : null}
			</Row>
			{rows().length === 0 ? (
				<Hint text="No runs yet — every finished run lands here." />
			) : (
				<Col style={{ gap: 3 }}>
					<Each of={rows()} key={(r) => r.key}>
						{(r) => {
							const open = () => openKey() === r().key;
							return (
								<View
									onPress={() => openKey.set(open() ? null : r().key)}
									hoverStyle={{ backgroundColor: C.hover }}
									style={{ borderRadius: 5, paddingVertical: 2 }}
								>
									<Row gap={8} style={{ alignItems: "center" }}>
										<Text style={{ fontSize: 9, color: C.dim, width: 14 }}>
											{open() ? "▾" : "▸"}
										</Text>
										{scope() === "all" ? (
											<Text
												style={{
													fontSize: 9,
													fontWeight: "700",
													color: accent(),
													width: 80,
													numberOfLines: 1,
												}}
											>
												{r().bot}
											</Text>
										) : null}
										<Text style={{ fontSize: 9, color: C.dim, width: 130 }}>
											{fmtTs(r().ts)}
										</Text>
										<Text
											style={{
												fontSize: 9,
												fontFamily: "monospace",
												color: kindColor(triggerKind(r().trigger)),
												width: 90,
												numberOfLines: 1,
											}}
										>
											{r().trigger}
										</Text>
										<Text
											style={{
												fontSize: 9,
												fontWeight: "700",
												color: statusColor(r().status),
												width: 52,
											}}
										>
											{r().status.toUpperCase()}
										</Text>
										<Mono size={9} color={C.dim} flex={1}>
											{fmtDur(r().durationMs)} · {r().summary}
										</Mono>
									</Row>
									{open() ? <RunDetail r={r()} /> : null}
								</View>
							);
						}}
					</Each>
				</Col>
			)}
		</Col>
	);
}
