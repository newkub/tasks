import { Text, View } from "nsh";
// `seedAgents` lives in this package's config/agents-seed.ts (moved out of
// the desktop shell's demo-seed so the tasks submodule merge has no
// reach-back into apps/desktop).
import { seedAgents } from "../../../config/agents-seed";
import { addSpaceItem, spaceItems } from "../../../../../../../packages/app-sdk/src/infra/space-items";
import { Btn, C, Col, Hint, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { useWin } from "../../../../../../../packages/app-sdk/src/infra/win";
import { AgentDetail } from "../agents/agents-detail";
import { ensureTriggerEngine } from "../../../infra/agents-engine";
import { AgentsList } from "../agents/agents-list";

// ---------------------------------------------------------------------------
// Tasks → Agents view — the retired Agents space lives on as a Tasks view.
// Jobs still persist under the `agents` space key (zero data migration);
// `seedAgents`/`ensureTriggerEngine` run against that namespace so persona,
// chat, site/email meta and triggers all keep working inside a project.
// ---------------------------------------------------------------------------
export function TasksAgents(props: { winId: string }) {
	const w = useWin();
	const winId = props.winId;
	const space = "agents";
	ensureTriggerEngine(w, space);
	seedAgents(winId, space, "_");
	const items = spaceItems(winId, space);
	const active = () => items().active;
	return (
		<Row style={{ flex: 1, minHeight: 0 }}>
			<View
				style={{
					width: 200,
					minWidth: 200,
					minHeight: 0,
					borderRightWidth: 1,
					borderRightColor: C.border,
				}}
			>
				<AgentsList winId={winId} space={space} />
			</View>
			<Col style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
				<Row
					style={{
						paddingHorizontal: 10,
						paddingVertical: 6,
						gap: 8,
						alignItems: "center",
						borderBottomWidth: 1,
						borderBottomColor: C.border,
					}}
				>
					<Text
						style={{ flex: 1, fontSize: 12, fontWeight: "600", color: C.fg }}
					>
						Agents
					</Text>
					<Btn
						label="+ New Job"
						small
						onPress={() => addSpaceItem(winId, space, (n) => `job-${n}`)}
					/>
				</Row>
				{active() ? (
					<View style={{ flex: 1, minHeight: 0 }}>
						<AgentDetail winId={winId} space={space} itemId={active() ?? ""} />
					</View>
				) : (
					<Col
						style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
					>
						<Hint text="Pick an agent on the left, or press + New Job to customize a persona, chat with it, or give it a site/email." />
					</Col>
				)}
			</Col>
		</Row>
	);
}
