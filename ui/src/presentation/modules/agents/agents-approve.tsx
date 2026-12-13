import { Text } from "nsh";
import { Modal } from "../../../../../../../packages/app-sdk/src/shared/modal";
import { Btn, C, Col, Mono, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import type { Win } from "../../../../../../../packages/app-sdk/src/infra/win";
import { type AgentAction, planOf } from "../../../infra/agents-core";
import { approvalSummary, needsApproval } from "../../../infra/agents-exec";

// ---------------------------------------------------------------------------
// Approval gate — plans containing `shell`/`fs_write` actions must be
// approved before the executor touches the machine. The modal lists every
// gated action; Approve runs the job, Deny just closes.
// ---------------------------------------------------------------------------

export function needsGate(actions: AgentAction[]): boolean {
	return actions.some(needsApproval);
}

export function ApproveModal(props: {
	open: () => boolean;
	close: () => void;
	win: Win;
	w: string;
	s: string;
	i: string;
	name: string;
	onApprove: () => void;
}) {
	if (!props.open()) return null;
	const gated = () =>
		planOf(props.w, props.s, props.i)().actions.filter(needsApproval);
	return (
		<Modal onClose={props.close}>
			<Col
				style={{
					width: 460,
					backgroundColor: C.panel,
					borderRadius: 12,
					borderWidth: 1,
					borderColor: C.border,
					padding: 14,
					gap: 10,
				}}
			>
				<Text style={{ fontSize: 13, fontWeight: "700", color: C.fg }}>
					Approve run — {props.name}
				</Text>
				<Text style={{ fontSize: 11, color: C.muted }}>
					This plan contains {gated().length} action(s) that change things:
				</Text>
				<Col
					style={{
						backgroundColor: C.elevated,
						borderRadius: 8,
						padding: 10,
						gap: 3,
					}}
				>
					{approvalSummary(planOf(props.w, props.s, props.i)().actions)
						.split("\n")
						.map((l) => (
							<Mono size={10} color={C.fg}>
								{l}
							</Mono>
						))}
				</Col>
				<Row style={{ justifyContent: "flex-end", gap: 8 }}>
					<Btn label="Deny" small onPress={props.close} />
					<Btn
						label="Approve & run"
						primary
						small
						onPress={() => {
							props.close();
							props.onApprove();
						}}
					/>
				</Row>
			</Col>
		</Modal>
	);
}
