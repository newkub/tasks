import { signal, Text, View } from "nsh";
import { setAppData } from "../../../../../../../packages/app-sdk/src/infra/app-data";
import {
	type FieldDef,
	patchTask,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Custom fields — typed per-list definitions (text/number/date/select) with
// values stored on the task as strings in `fields`, so old blobs stay valid.
// Defs persist under the "fielddefs" app-data key; extra ad-hoc keys on a
// task still render as text fields.
// ---------------------------------------------------------------------------

const NEXT_TYPE: Record<FieldDef["type"], FieldDef["type"]> = {
	text: "number",
	number: "date",
	date: "select",
	select: "url",
	url: "checkbox",
	checkbox: "text",
};

function FieldValue(props: { ctx: TaskCtx; t: () => Task; def: FieldDef }) {
	const { ctx, t, def } = props;
	const id = () => t().id;
	const val = () => t().fields?.[def.key] ?? "";
	const set = (v: string) => {
		const f = { ...(t().fields ?? {}) };
		if (v.trim()) f[def.key] = v;
		else delete f[def.key];
		patchTask(ctx, id(), { fields: Object.keys(f).length ? f : undefined });
	};
	if (def.type === "select") {
		const opts = def.options ?? [];
		return (
			<Tool
				label={val() || "—"}
				onPress={() => {
					const i = opts.indexOf(val());
					set(opts[(i + 1) % opts.length] ?? "");
				}}
			/>
		);
	}
	if (def.type === "checkbox") {
		// Tri-state stored as "yes"/"no" strings in `fields`.
		const label = val() === "yes" ? "☑" : val() === "no" ? "☐" : "—";
		return (
			<Tool
				label={label}
				onPress={() =>
					set(val() === "yes" ? "no" : val() === "no" ? "" : "yes")
				}
			/>
		);
	}
	return (
		<View style={{ flex: 1, minWidth: 0 }}>
			<Plain
				flex={1}
				value={() => val()}
				onChange={(v) => {
					if (def.type === "number" && v !== "" && !/^-?\d*\.?\d*$/.test(v))
						return;
					if (def.type === "date" && v !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(v))
						return;
					if (
						def.type === "url" &&
						v !== "" &&
						!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)
					)
						return;
					set(v);
				}}
				placeholder={
					def.type === "date"
						? "YYYY-MM-DD"
						: def.type === "url"
							? "https://…"
							: "value"
				}
			/>
		</View>
	);
}

/// Value editors for every defined field plus ad-hoc leftovers.
export function TaskFields(props: { ctx: TaskCtx; t: () => Task }) {
	const { ctx, t } = props;
	const defs = () => ctx.fieldDefs();
	const stray = () => {
		const known = new Set(defs().map((d) => d.key));
		return Object.keys(t().fields ?? {}).filter((k) => !known.has(k));
	};
	const allDefs = (): FieldDef[] => [
		...defs(),
		...stray().map((k) => ({ key: k, label: k, type: "text" as const })),
	];
	return (
		<Col gap={2} style={{ paddingLeft: 4 }}>
			<Text
				style={{
					fontSize: 9,
					fontWeight: "700",
					color: C.dim,
					letterSpacing: 0.5,
				}}
			>
				CUSTOM FIELDS
			</Text>
			{allDefs().map((d) => (
				<Row gap={6}>
					<Text style={{ fontSize: 10, color: C.dim, width: 88 }}>
						{d.label}
						{d.type !== "text" ? ` ·${d.type}` : ""}
					</Text>
					<FieldValue ctx={ctx} t={t} def={d} />
				</Row>
			))}
		</Col>
	);
}

/// List-level field definition editor — add/remove defs, pick the type,
/// edit select options. Persisted under "fielddefs".
export function FieldDefsEditor(props: { ctx: TaskCtx }) {
	const { ctx } = props;
	const defs = () => ctx.fieldDefs();
	const persist = (next: FieldDef[]) => {
		ctx.fieldDefs.set(next);
		setAppData(ctx.winId, ctx.space, ctx.itemId, "fielddefs", next);
	};
	const draftLabel = signal("");
	const draftType = signal<FieldDef["type"]>("text");
	const draftOpts = signal("");
	const add = () => {
		const label = draftLabel().trim();
		if (!label) return;
		const key = label.toLowerCase().replace(/[^a-z0-9]+/g, "_");
		if (defs().some((d) => d.key === key)) return;
		const def: FieldDef = { key, label, type: draftType() };
		if (draftType() === "select") {
			const opts = draftOpts()
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean);
			if (opts.length) def.options = opts;
		}
		persist([...defs(), def]);
		draftLabel.set("");
		draftOpts.set("");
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
				CUSTOM FIELD DEFS — {defs().length}
			</Text>
			{defs().map((d) => (
				<Row gap={6}>
					<Text style={{ fontSize: 10, color: C.muted, width: 110 }}>
						{d.label}
					</Text>
					<Tool
						label={d.type}
						onPress={() =>
							persist(
								defs().map((x) =>
									x.key === d.key ? { ...x, type: NEXT_TYPE[x.type] } : x,
								),
							)
						}
					/>
					{d.type === "select" ? (
						<View style={{ flex: 1, minWidth: 0 }}>
							<Plain
								flex={1}
								value={() => (d.options ?? []).join(", ")}
								onChange={(v) =>
									persist(
										defs().map((x) =>
											x.key === d.key
												? {
														...x,
														options: v
															.split(",")
															.map((s) => s.trim())
															.filter(Boolean),
													}
												: x,
										),
									)
								}
								placeholder="opt1, opt2…"
							/>
						</View>
					) : null}
					<Tool
						label="×"
						onPress={() => persist(defs().filter((x) => x.key !== d.key))}
					/>
				</Row>
			))}
			<Row gap={6} wrap>
				<View style={{ width: 130 }}>
					<Plain
						flex={1}
						value={draftLabel}
						onChange={(v) => draftLabel.set(v)}
						placeholder="field name"
					/>
				</View>
				<Tool
					label={draftType()}
					onPress={() => draftType.set(NEXT_TYPE[draftType()])}
				/>
				{draftType() === "select" ? (
					<View style={{ width: 160 }}>
						<Plain
							flex={1}
							value={draftOpts}
							onChange={(v) => draftOpts.set(v)}
							placeholder="opt1, opt2…"
						/>
					</View>
				) : null}
				<Btn label="+ field" small onPress={add} />
			</Row>
		</Col>
	);
}
