import { signal, Text, View } from "nsh";
import { selectSpaceItem, spaceItems } from "../../../../../../../packages/app-sdk/src/infra/space-items";
import { statusColor } from "../../../../../../../packages/app-sdk/src/shared/status";
import { C, Col, Mono, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import {
	configOf,
	estTokens,
	type JobStatus,
	jobOf,
	metaOf,
	planOf,
} from "../../../infra/agents-core";
import { gatedActions } from "../../../infra/agents-triggers";

const FILTERS: (JobStatus | "all")[] = [
	"all",
	"idle",
	"running",
	"done",
	"warn",
	"error",
];

/// Queue view — every job tab in this space with its live status, step
/// progress and token estimate. Text search + status chips filter the
/// rows; pressing a row switches to that job's tab.
export function AgentsQueue(props: {
	winId: string;
	space: string;
	currentId: string;
}) {
	const { winId: w, space: s } = props;
	const items = () => spaceItems(w, s)().items;
	const q = signal("");
	const filter = signal<JobStatus | "all">("all");
	// Approval inbox — jobs whose plan has gated actions not covered by
	// auto/allowGlobs and aren't in dry-run; the chip filters to them.
	const apprOnly = signal(false);
	const needsAppr = (id: string) => {
		const cfg = configOf(w, s, id)();
		if (cfg.auto || cfg.dryRun) return false;
		return gatedActions(cfg, planOf(w, s, id)().actions).length > 0;
	};
	const apprCount = () => items().filter((it) => needsAppr(it.id)).length;
	const match = (it: { id: string; label: string }, status: JobStatus) => {
		const needle = q().trim().toLowerCase();
		if (needle && !it.label.toLowerCase().includes(needle)) return false;
		if (apprOnly() && !needsAppr(it.id)) return false;
		return filter() === "all" || status === filter();
	};
	// Queue order: meta.prio desc (higher first), stable within ties.
	const rows = () =>
		items()
			.map((it) => ({ it, job: jobOf(w, s, it.id)() }))
			.sort(
				(a, b) =>
					(metaOf(w, s, b.it.id)().prio ?? 0) -
					(metaOf(w, s, a.it.id)().prio ?? 0),
			)
			.filter((r) => match(r.it, r.job.status));
	const count = (st: JobStatus | "all") =>
		st === "all"
			? items().length
			: items().filter((it) => jobOf(w, s, it.id)().status === st).length;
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
			<Row style={{ alignItems: "center", gap: 8 }}>
				<Text
					style={{
						fontSize: 10,
						fontWeight: "700",
						letterSpacing: 0.8,
						color: C.dim,
					}}
				>
					QUEUE · {rows().length}/{items().length}
				</Text>
				<View style={{ flex: 1 }} />
				<Row style={{ gap: 4 }}>
					{apprCount() > 0 ? (
						<Tool
							label={`⚠${apprCount()}`}
							active={apprOnly()}
							onPress={() => apprOnly.set(!apprOnly())}
						/>
					) : null}
					<Each of={FILTERS} key={(f) => f}>
						{(f) => (
							<Tool
								label={`${f()} ${count(f())}`}
								active={filter() === f()}
								onPress={() => filter.set(f())}
							/>
						)}
					</Each>
				</Row>
			</Row>
			<Plain
				value={() => q()}
				onChange={(v) => q.set(v)}
				placeholder="Filter jobs by name…"
			/>
			{rows().length === 0 ? (
				<Text style={{ fontSize: 11, color: C.dim, paddingVertical: 4 }}>
					No jobs match — add one with + New Job in the sidebar.
				</Text>
			) : (
				<Col style={{ gap: 2 }}>
					<Each of={rows()} key={(r) => r.it.id}>
						{(r) => (
							<View
								onPress={() => selectSpaceItem(w, s, r().it.id)}
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 8,
									paddingVertical: 5,
									paddingHorizontal: 6,
									borderRadius: 6,
									backgroundColor:
										r().it.id === props.currentId ? C.elevated : "transparent",
								}}
								hoverStyle={{ backgroundColor: C.hover }}
							>
								<View
									style={{
										width: 8,
										height: 8,
										borderRadius: 4,
										backgroundColor: statusColor(r().job.status),
									}}
								/>
								<Text
									style={{
										flex: 1,
										minWidth: 0,
										numberOfLines: 1,
										fontSize: 12,
										color: C.fg,
									}}
								>
									{r().it.label}
								</Text>
								{(metaOf(w, s, r().it.id)().prio ?? 0) > 0 ? (
									<Mono size={8} color={C.primary}>
										▲{metaOf(w, s, r().it.id)().prio}
									</Mono>
								) : null}
								<Text style={{ fontSize: 10, color: C.dim }}>
									{r().job.step}/4 · ~{estTokens(r().job)} tok
								</Text>
							</View>
						)}
					</Each>
				</Col>
			)}
		</Col>
	);
}
