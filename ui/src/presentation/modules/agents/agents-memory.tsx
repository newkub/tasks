import { signal, Text, View } from "nsh";
import { Btn, C, Col, Hint, Plain, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { memoryOf, setMemory } from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Memory card — the job's key→value fact store. `memory_get`/`memory_set`
// actions read/write it during runs and ai actions get it injected as
// system context; this table is the human editor for the same doc.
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

export function MemoryPanel(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const mem = memoryOf(w, s, i);
	const entries = () =>
		Object.entries(mem()).sort(([a], [b]) => a.localeCompare(b));
	const setEntry = (k: string, v: string) =>
		setMemory(w, s, i, { ...mem(), [k]: v });
	const del = (k: string) => {
		const next = { ...mem() };
		delete next[k];
		setMemory(w, s, i, next);
	};
	// Draft row for adding a key — commits on blur-equivalent (every
	// keystroke writes through once the key is non-empty).
	const newKey = signal("");
	const newVal = signal("");
	const add = () => {
		const k = newKey().trim();
		if (!k) return;
		setEntry(k, newVal());
		newKey.set("");
		newVal.set("");
	};
	return (
		<Col style={card()}>
			<Row style={{ alignItems: "center" }}>
				<Text style={heading()}>MEMORY · {entries().length}</Text>
				<View style={{ flex: 1 }} />
				<Hint text="memory_get / memory_set actions + ai context" />
			</Row>
			<Each of={entries()} key={(e) => e[0]}>
				{(e) => {
					const k = e()[0];
					return (
						<Row gap={6} style={{ alignItems: "center" }}>
							<Text
								style={{
									width: 110,
									fontSize: 10,
									fontFamily: "monospace",
									color: C.primary,
									numberOfLines: 1,
								}}
							>
								{k}
							</Text>
							<Plain
								flex={1}
								value={() => mem()[k] ?? ""}
								onChange={(nv) => setEntry(k, nv)}
								placeholder="value"
							/>
							<Btn label="×" small onPress={() => del(k)} />
						</Row>
					);
				}}
			</Each>
			{entries().length === 0 ? (
				<Hint text="Empty — memory_set actions and this table share the same store." />
			) : null}
			<Row gap={6}>
				<Plain
					flex={1}
					value={() => newKey()}
					onChange={(v) => newKey.set(v)}
					placeholder="new key"
				/>
				<Plain
					flex={2}
					value={() => newVal()}
					onChange={(v) => newVal.set(v)}
					placeholder="value"
				/>
				<Btn label="Add" small primary onPress={add} />
			</Row>
		</Col>
	);
}
