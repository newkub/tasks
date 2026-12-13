import { Text, View } from "nsh";
import { statusColor, statusTint } from "../../../../../../../packages/app-sdk/src/shared/status";
import { C, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import type { AgentAction } from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// PlanProgress — compact action chips for the detail header: one per plan
// action, green once the executor has passed it, amber while in flight.
// ---------------------------------------------------------------------------

export function PlanProgress(props: {
	job: () => { status: string; step: number };
	actions: () => AgentAction[];
}) {
	const job = props.job;
	const running = () => job().status === "running";
	return (
		<Row style={{ padding: 12, gap: 8, flexWrap: "wrap" }}>
			{props.actions().length === 0 ? (
				<Text style={{ fontSize: 10, color: C.dim }}>
					no actions yet — add some in ACTIONS below
				</Text>
			) : (
				<Each of={props.actions()} key="index">
					{(a, idx) => {
						const done = () => job().step > idx();
						const cur = () => running() && job().step === idx();
						const tone = () => (done() ? "done" : cur() ? "running" : "");
						return (
							<View
								style={{
									paddingHorizontal: 7,
									paddingVertical: 3,
									borderRadius: 6,
									borderWidth: 1,
									borderColor: tone() ? statusTint(tone(), "55") : C.border,
									backgroundColor: tone()
										? statusTint(tone(), "11")
										: "transparent",
								}}
							>
								<Text
									style={{
										fontSize: 9,
										fontWeight: "600",
										color: tone() ? statusColor(tone()) : C.dim,
									}}
								>
									{a().type}
								</Text>
							</View>
						);
					}}
				</Each>
			)}
		</Row>
	);
}
