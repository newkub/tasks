import type { Signal } from "nsh";
import { signal, Text, View } from "nsh";
import { appData, setAppData } from "../../../../../../../packages/app-sdk/src/infra/app-data";
import type { Priority, TaskCtx } from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Filter presets — named snapshots of the filter row (query, hide-done,
// priority, overdue, favs) persisted per list under "filterpresets".
// Extracted from tasks-extra.tsx for the 250-line cap.
// ---------------------------------------------------------------------------

export interface FilterPreset {
	name: string;
	f: {
		q: string;
		hideDone: boolean;
		prio: Priority | "all";
		overdue: boolean;
		favOnly: boolean;
	};
}

export function PresetsPanel(props: {
	ctx: TaskCtx;
	query: Signal<string>;
	hideDone: Signal<boolean>;
	prioF: Signal<Priority | "all">;
	odOnly: Signal<boolean>;
	favOnly: Signal<boolean>;
	onDone: () => void;
}) {
	const { ctx } = props;
	const presets = appData<FilterPreset[]>(
		ctx.winId,
		ctx.space,
		ctx.itemId,
		"filterpresets",
		[],
	);
	const presetName = signal("");
	const applyPreset = (p: FilterPreset) => {
		props.query.set(p.f.q);
		props.hideDone.set(p.f.hideDone);
		props.prioF.set(p.f.prio);
		props.odOnly.set(p.f.overdue);
		props.favOnly.set(p.f.favOnly);
	};
	const savePreset = () => {
		const name = presetName().trim();
		if (!name) return;
		setAppData(ctx.winId, ctx.space, ctx.itemId, "filterpresets", [
			...presets().filter((x) => x.name !== name),
			{
				name,
				f: {
					q: props.query(),
					hideDone: props.hideDone(),
					prio: props.prioF(),
					overdue: props.odOnly(),
					favOnly: props.favOnly(),
				},
			},
		]);
		presetName.set("");
	};
	return (
		<Col
			gap={4}
			style={{
				marginHorizontal: 12,
				marginBottom: 8,
				padding: 10,
				backgroundColor: C.panel,
				borderRadius: 8,
			}}
		>
			<Text style={{ fontSize: 10, color: C.dim }}>
				FILTER PRESETS — save the current filter row under a name
			</Text>
			{presets().map((p) => (
				<Row gap={6}>
					<Tool label={p.name} onPress={() => applyPreset(p)} />
					<Text style={{ fontSize: 10, color: C.muted }}>
						{p.f.q || "—"} {p.f.prio !== "all" ? p.f.prio : ""}
					</Text>
					<View style={{ flex: 1 }} />
					<Tool
						label="×"
						onPress={() =>
							setAppData(
								ctx.winId,
								ctx.space,
								ctx.itemId,
								"filterpresets",
								presets().filter((x) => x.name !== p.name),
							)
						}
					/>
				</Row>
			))}
			<Row gap={6}>
				<View style={{ width: 120 }}>
					<Plain
						flex={1}
						value={presetName}
						onChange={(v) => presetName.set(v)}
						onSubmit={savePreset}
						placeholder="preset name"
					/>
				</View>
				<Btn label="Save current" small onPress={savePreset} />
				<Btn label="Close" small onPress={props.onDone} />
			</Row>
		</Col>
	);
}
