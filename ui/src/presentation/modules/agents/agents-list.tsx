import { Scroll, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { appById } from "../../../../../../../packages/app-sdk/src/config/registry";
import {
	type SpaceItem,
	selectSpaceItem,
	spaceItems,
} from "../../../../../../../packages/app-sdk/src/infra/space-items";
import { statusColor } from "../../../../../../../packages/app-sdk/src/shared/status";
import { C, Col, inputBase, Mono, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { winState } from "../../../../../../../packages/app-sdk/src/infra/win";
import { configOf, jobOf, metaOf } from "../../../infra/agents-core";
import { multiOpen } from "../../../infra/agents-multi";
import { TRIGGER_INFO } from "../../../domain/agents-trigger-meta";
import { fireJob } from "../../../infra/agents-triggers";

// ---------------------------------------------------------------------------
// Agents space — Telegram-style conversation list. Each row is one agent
// job: status-colored avatar dot, name, last log line as preview, and a
// status badge on the right. Search filters by name; the header shows the
// live running count. Clicking selects the job tab.
// ---------------------------------------------------------------------------

export function AgentsList(props: { winId: string; space: string }) {
	const { winId: w, space: s } = props;
	const accent = () => appById("agents")?.accent ?? C.primary;
	const items = spaceItems(w, s);
	const active = () => items().active;
	const query = signal("");
	const running = () =>
		items().items.filter((it) => jobOf(w, s, it.id)().status === "running")
			.length;
	// Search matches the label plus meta.tags/meta.folder (comma lists);
	// rows then group under their folder header ("" stays ungrouped on
	// top, preserving sidebar order within each group).
	const shown = () => {
		const q = query().trim().toLowerCase();
		return items().items.filter((it) => {
			if (!q) return true;
			const m = metaOf(w, s, it.id)();
			const hay = `${it.label} ${m.tags ?? ""} ${m.folder ?? ""}`.toLowerCase();
			return hay.includes(q);
		});
	};
	// Folder grouping: ungrouped ("") rows first in sidebar order, then
	// one section per distinct meta.folder (first-seen order).
	const groups = (): { folder: string; rows: SpaceItem[] }[] => {
		const rows = shown();
		const out: { folder: string; rows: SpaceItem[] }[] = [
			{ folder: "", rows: [] },
		];
		const byFolder = new Map<string, SpaceItem[]>();
		for (const it of rows) {
			const f = metaOf(w, s, it.id)().folder?.trim() ?? "";
			if (!f) {
				out[0].rows.push(it);
				continue;
			}
			let g = byFolder.get(f);
			if (!g) {
				g = [];
				byFolder.set(f, g);
				out.push({ folder: f, rows: g });
			}
			g.push(it);
		}
		return out.filter((g) => g.rows.length > 0);
	};
	return (
		<Col
			style={{
				width: 230,
				minWidth: 230,
				borderRightWidth: 1,
				borderRightColor: C.border,
				backgroundColor: C.panel,
			}}
		>
			<Row
				style={{
					paddingHorizontal: 12,
					paddingVertical: 10,
					alignItems: "center",
					borderBottomWidth: 1,
					borderBottomColor: C.border,
				}}
			>
				<Text style={{ flex: 1, fontSize: 11, fontWeight: "700", color: C.fg }}>
					AGENTS
				</Text>
				{running() > 0 ? (
					<Mono size={9} color={C.warning}>
						{running()}▶
					</Mono>
				) : null}
				<Mono size={9} color={C.dim}>
					{items().items.length}
				</Mono>
				<Tool
					label="⧉"
					active={multiOpen()}
					onPress={() => multiOpen.set(!multiOpen())}
				/>
			</Row>
			<View style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
				<Input
					style={[inputBase, { height: 24, fontSize: 10 }]}
					value={query()}
					onChange={({ value }) => query.set(value)}
					placeholder="Search agents…"
				/>
			</View>
			<Scroll style={{ flex: 1, minHeight: 0 }}>
				<Each of={groups()} key={(g) => g.folder}>
					{(g) => (
						<Col>
							{g().folder ? (
								<Text
									style={{
										paddingHorizontal: 12,
										paddingTop: 8,
										paddingBottom: 2,
										fontSize: 9,
										fontWeight: "700",
										letterSpacing: 0.8,
										color: C.dim,
									}}
								>
									📁 {g().folder.toUpperCase()} · {g().rows.length}
								</Text>
							) : null}
							<Each of={g().rows} key={(it) => it.id}>
								{(it) => {
									const job = jobOf(w, s, it().id);
									const cfg = configOf(w, s, it().id);
									const sel = () => active() === it().id;
									const preview = () =>
										job()
											.log[job().log.length - 1]?.split(" ")
											.slice(2)
											.join(" ") ??
										(it().label.includes("job") ? "Ready to run" : it().label);
									return (
										<View
											onPress={() => selectSpaceItem(w, s, it().id)}
											hoverStyle={{ backgroundColor: C.elevated }}
											style={{
												flexDirection: "row",
												alignItems: "center",
												gap: 10,
												paddingHorizontal: 12,
												paddingVertical: 9,
												backgroundColor: sel() ? C.elevated : "transparent",
												borderLeftWidth: sel() ? 2 : 0,
												borderLeftColor: accent(),
											}}
										>
											<View
												style={{
													width: 34,
													height: 34,
													borderRadius: 17,
													backgroundColor: `${accent()}22`,
													alignItems: "center",
													justifyContent: "center",
												}}
											>
												<Text style={{ fontSize: 13, color: accent() }}>
													{metaOf(w, s, it().id)().avatar?.trim() || "◈"}
												</Text>
												<View
													style={{
														position: "absolute",
														top: 0,
														right: 0,
														width: 9,
														height: 9,
														borderRadius: 5,
														backgroundColor: statusColor(job().status),
														borderWidth: 1.5,
														borderColor: C.panel,
													}}
												/>
											</View>
											<Col style={{ flex: 1, minWidth: 0, gap: 1 }}>
												<Text
													style={{
														fontSize: 11,
														fontWeight: sel() ? "700" : "500",
														color: sel() ? C.fg : C.muted,
														numberOfLines: 1,
													}}
												>
													{it().label}
												</Text>
												<Text
													style={{
														fontSize: 10,
														color: C.dim,
														numberOfLines: 1,
													}}
												>
													{preview()}
												</Text>
											</Col>
											{cfg().mode !== "manual" ? (
												<Tool
													label={`${TRIGGER_INFO[cfg().mode].icon}${cfg().paused ? "‖" : ""}`}
													active={cfg().paused}
													onPress={() => selectSpaceItem(w, s, it().id)}
												/>
											) : null}
											<Tool
												label="▶"
												onPress={() =>
													fireJob(winState(w), w, s, it().id, "manual")
												}
											/>
											<Mono size={8} color={statusColor(job().status)}>
												{job().status.toUpperCase()}
											</Mono>
										</View>
									);
								}}
							</Each>
						</Col>
					)}
				</Each>
				{shown().length === 0 ? (
					<Text
						style={{
							padding: 16,
							fontSize: 10,
							color: C.dim,
							textAlign: "center",
						}}
					>
						{items().items.length === 0
							? "No agents yet — press + New Job above."
							: "No agents match the search."}
					</Text>
				) : null}
			</Scroll>
		</Col>
	);
}
