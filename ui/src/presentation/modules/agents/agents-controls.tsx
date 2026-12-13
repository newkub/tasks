import { signal, Text, View } from "nsh";
import { Checkbox, Switch } from "nsh/base";
import { C, Col, Plain, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import {
	type JobMeta,
	metaOf,
	PERM_DEFS,
	type Perms,
	setMeta,
} from "../../../infra/agents-core";

// Style factories — `C` getters must be read during render, not frozen at
// module load, so the chrome follows theme switches.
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

function SectionLabel(props: { text: string }) {
	return <Text style={heading()}>{props.text.toUpperCase()}</Text>;
}

/// Permissions + schedule for one job tab. Permissions gate Run in
/// `AgentsApp`; the interval drives its auto re-run effect; the
/// TemplatesRow below it is the gallery (agents-templates.tsx).
export function JobControls(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const meta = metaOf(w, s, i);
	const patch = (p: Partial<JobMeta>) => setMeta(w, s, i, { ...meta(), ...p });
	const setPerm = (k: keyof Perms, v: boolean) =>
		patch({ perms: { ...meta().perms, [k]: v } });
	const granted = () => PERM_DEFS.filter((p) => meta().perms[p.key]).length;
	// Interval edits commit on change; the text signal is the field's own.
	const iv = signal(String(meta().interval));
	const commitInterval = (v: string) => {
		iv.set(v);
		const n = Math.floor(Number(v));
		if (Number.isFinite(n) && n >= 5 && n <= 86400) patch({ interval: n });
	};
	return (
		<Col style={card()}>
			<SectionLabel text="Permissions" />
			<Row wrap gap={14}>
				<Each of={PERM_DEFS} key={(p) => p.key}>
					{(p) => (
						<Row style={{ gap: 6 }}>
							<Checkbox
								checked={meta().perms[p().key]}
								onChange={(e) => setPerm(p().key, e.checked)}
							/>
							<Col style={{ gap: 0 }}>
								<Text style={{ fontSize: 11, color: C.fg }}>{p().label}</Text>
								<Text style={{ fontSize: 10, color: C.dim }}>{p().hint}</Text>
							</Col>
						</Row>
					)}
				</Each>
				<View style={{ flex: 1 }} />
				<Text style={{ fontSize: 10, color: C.dim }}>
					{granted()}/3 granted
				</Text>
			</Row>
			<Row style={{ gap: 10, alignItems: "center" }}>
				<Switch
					checked={meta().autoRun}
					onChange={(e) => patch({ autoRun: e.checked })}
				>
					<Text style={{ fontSize: 11, color: C.fg }}>Auto re-run</Text>
				</Switch>
				<Plain
					width={64}
					value={() => iv()}
					onChange={commitInterval}
					placeholder="30"
				/>
				<Text style={{ fontSize: 10, color: C.dim }}>
					every {meta().interval}s after each run
				</Text>
			</Row>
		</Col>
	);
}

/// The templates gallery card lives in agents-templates.tsx
/// (`<TemplatesRow/>`) — the detail pane renders it next to this card.
