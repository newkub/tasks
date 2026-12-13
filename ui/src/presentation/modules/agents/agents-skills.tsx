import { signal, Text, View } from "nsh";
import { Btn, C, Col, Hint, Plain, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import {
	type AgentAction,
	planOf,
	type SkillPack,
	setPlan,
	setSkills,
	skillsOf,
	uid,
} from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Skills card — reusable action templates. A skill is a named
// {actions[]} preset stored space-wide; "Insert" appends a copy to this
// job's plan, "Save plan" snapshots the current actions as a new skill.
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

export function SkillsPanel(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const skills = skillsOf(w, s);
	const plan = planOf(w, s, i);
	const name = signal("");
	const insert = (sk: SkillPack) => {
		const copy = sk.actions.map((a) => ({ ...a }) as AgentAction);
		setPlan(w, s, i, { actions: [...plan().actions, ...copy] });
	};
	const save = () => {
		const n = name().trim();
		if (!n || plan().actions.length === 0) return;
		const copy = plan().actions.map((a) => ({ ...a }) as AgentAction);
		setSkills(w, s, [...skills(), { id: uid(), name: n, actions: copy }]);
		name.set("");
	};
	const del = (id: string) =>
		setSkills(
			w,
			s,
			skills().filter((x) => x.id !== id),
		);
	return (
		<Col style={card()}>
			<Row style={{ alignItems: "center" }}>
				<Text style={heading()}>SKILLS · {skills().length}</Text>
				<View style={{ flex: 1 }} />
				<Hint text="reusable action packs" />
			</Row>
			<Each of={skills()} key={(sk) => sk.id}>
				{(sk) => (
					<Row gap={8} style={{ alignItems: "center" }}>
						<Text
							style={{
								flex: 1,
								minWidth: 0,
								numberOfLines: 1,
								fontSize: 11,
								color: C.fg,
							}}
						>
							{sk().name}
						</Text>
						<Text style={{ fontSize: 9, color: C.dim }}>
							{sk().actions.length} action(s)
						</Text>
						<Btn label="Insert" small primary onPress={() => insert(sk())} />
						<Btn label="×" small onPress={() => del(sk().id)} />
					</Row>
				)}
			</Each>
			{skills().length === 0 ? (
				<Hint text="No skills yet — build a plan, name it, save." />
			) : null}
			<Row gap={6}>
				<Plain
					flex={1}
					value={() => name()}
					onChange={(v) => name.set(v)}
					placeholder="skill name — e.g. nightly-backup"
				/>
				<Btn
					label="Save plan as skill"
					small
					disabled={plan().actions.length === 0}
					onPress={save}
				/>
			</Row>
		</Col>
	);
}
