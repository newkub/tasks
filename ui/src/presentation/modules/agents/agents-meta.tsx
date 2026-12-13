import { signal, Text, View } from "nsh";
import { Switch } from "nsh/base";
import { Btn, C, Col, Hint, Plain, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { type JobMeta, metaOf, setMeta } from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Job meta card — the JobMeta knobs that aren't permissions or triggers:
// persona (merged into every ai action's system context), avatar glyph,
// comma-separated tags + folder (list search/grouping), queue priority,
// per-plan concurrency override, the gitContext flag (git status injected
// into ai prompts) and the per-plan env map (`${NAME}` expansion checks
// it before process.env — see agents-util.expandVars).
// ---------------------------------------------------------------------------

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
			width={props.width ?? 48}
			value={props.value}
			onChange={props.onChange}
			placeholder={props.placeholder}
		/>
	);
}

export function MetaPanel(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const meta = metaOf(w, s, i);
	const patch = (p: Partial<JobMeta>) => setMeta(w, s, i, { ...meta(), ...p });
	const env = () => meta().env ?? {};
	const setEnv = (k: string, v: string) => patch({ env: { ...env(), [k]: v } });
	const delEnv = (k: string) => {
		const next = { ...env() };
		delete next[k];
		patch({ env: next });
	};
	const newKey = signal("");
	const newVal = signal("");
	const addEnv = () => {
		const k = newKey().trim();
		if (!k) return;
		setEnv(k, newVal());
		newKey.set("");
		newVal.set("");
	};
	const prio = signal(String(meta().prio ?? 0));
	const commitPrio = (v: string) => {
		prio.set(v);
		const n = Math.floor(Number(v));
		if (Number.isFinite(n) && n >= -9 && n <= 9) patch({ prio: n });
	};
	const maxPar = signal(String(meta().maxParallel ?? 0));
	const commitMaxPar = (v: string) => {
		maxPar.set(v);
		const n = Math.floor(Number(v));
		if (v.trim() === "") patch({ maxParallel: 0 });
		else if (Number.isFinite(n) && n >= 0 && n <= 16) patch({ maxParallel: n });
	};
	return (
		<Col style={card()}>
			<Row style={{ alignItems: "center" }}>
				<Text style={heading()}>JOB META</Text>
				<View style={{ flex: 1 }} />
				<Hint text="persona · tags · folder · prio · env · git" />
			</Row>
			<Row wrap gap={6}>
				<Plain
					flex={2}
					value={() => meta().persona ?? ""}
					onChange={(v) => patch({ persona: v })}
					placeholder="persona — system prompt merged into every ai action"
				/>
				<Plain
					width={56}
					value={() => meta().avatar ?? ""}
					onChange={(v) => patch({ avatar: v })}
					placeholder="◈"
				/>
			</Row>
			<Row wrap gap={6}>
				<Plain
					flex={1}
					value={() => meta().email ?? ""}
					onChange={(v) => patch({ email: v })}
					placeholder="email — agent's own address (shown in chat)"
				/>
				<Plain
					flex={1}
					value={() => meta().site ?? ""}
					onChange={(v) => patch({ site: v })}
					placeholder="site — agent's own page URL (https://…)"
				/>
			</Row>
			<Row wrap gap={6}>
				<Plain
					flex={1}
					value={() => meta().tags ?? ""}
					onChange={(v) => patch({ tags: v })}
					placeholder="tags — comma-separated, searchable"
				/>
				<Plain
					flex={1}
					value={() => meta().folder ?? ""}
					onChange={(v) => patch({ folder: v })}
					placeholder="folder — sidebar group label"
				/>
				<Text style={{ fontSize: 10, color: C.dim }}>prio</Text>
				<NumField
					width={40}
					value={() => prio()}
					onChange={commitPrio}
					placeholder="0"
				/>
				<Text style={{ fontSize: 10, color: C.dim }}>par</Text>
				<NumField
					width={40}
					value={() => maxPar()}
					onChange={commitMaxPar}
					placeholder="0"
				/>
			</Row>
			<Hint text="prio sorts the queue (higher first); par overrides the global parallel cap (0 = global 2)." />
			<Row style={{ gap: 6, alignItems: "center" }}>
				<Switch
					checked={!!meta().gitContext}
					onChange={(e) => patch({ gitContext: e.checked })}
				>
					<Text style={{ fontSize: 11, color: C.fg }}>
						git context — inject git status into ai prompts
					</Text>
				</Switch>
			</Row>
			<Col gap={4}>
				<Row style={{ alignItems: "center" }}>
					<Text style={heading()}>ENV · {Object.keys(env()).length}</Text>
					<View style={{ flex: 1 }} />
					<Hint text="${NAME} in actions/paths — stored plaintext in prefs" />
				</Row>
				<Each of={Object.entries(env())} key={(e) => e[0]}>
					{(e) => (
						<Row gap={6} style={{ alignItems: "center" }}>
							<Text
								style={{
									width: 120,
									fontSize: 10,
									fontFamily: "monospace",
									color: C.primary,
									numberOfLines: 1,
								}}
							>
								{e()[0]}
							</Text>
							<Plain
								flex={1}
								value={() => env()[e()[0]] ?? ""}
								onChange={(v) => setEnv(e()[0], v)}
								placeholder="value"
							/>
							<Btn label="×" small onPress={() => delEnv(e()[0])} />
						</Row>
					)}
				</Each>
				<Row gap={6}>
					<Plain
						flex={1}
						value={() => newKey()}
						onChange={(v) => newKey.set(v)}
						placeholder="VAR_NAME"
					/>
					<Plain
						flex={2}
						value={() => newVal()}
						onChange={(v) => newVal.set(v)}
						placeholder="value"
					/>
					<Btn label="Add" small primary onPress={addEnv} />
				</Row>
			</Col>
		</Col>
	);
}
