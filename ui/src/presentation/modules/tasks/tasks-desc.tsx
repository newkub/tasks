import {
	patchTask,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Col, Plain } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Task description — free-text notes body on the task (`desc`), edited in
// the expanded detail as a small multiline field. Extracted from
// tasks-detail.tsx for the line cap.
// ---------------------------------------------------------------------------

export function TaskDesc(props: { ctx: TaskCtx; t: () => Task }) {
	const { ctx, t } = props;
	return (
		<Col gap={2} style={{ paddingLeft: 4 }}>
			<Plain
				multiline
				height={56}
				flex={1}
				value={() => t().desc ?? ""}
				onChange={(v) =>
					patchTask(ctx, t().id, { desc: v.trim() ? v : undefined })
				}
				placeholder="Notes — context, links, acceptance criteria…"
			/>
		</Col>
	);
}
