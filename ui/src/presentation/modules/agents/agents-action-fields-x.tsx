import { Plain, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import type { FieldApi } from "./agents-action-fields";
import type { AgentAction } from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Cross-space + mux action fields — agent_run / task_create / doc_write /
// term_read / term_write. Split out of agents-action-fields.tsx to keep
// both files under the 250-line cap; ActionFields delegates here for
// these types.
// ---------------------------------------------------------------------------

function Field(props: {
	value: () => string;
	onChange: (v: string) => void;
	placeholder: string;
	multiline?: boolean;
	flex?: number;
	width?: number;
}) {
	return (
		<Plain
			flex={props.flex}
			width={props.width}
			multiline={props.multiline}
			height={props.multiline ? 56 : undefined}
			value={props.value}
			onChange={props.onChange}
			placeholder={props.placeholder}
		/>
	);
}

/// Field block for the cross-space/mux action types (see header).
export function XActionFields(props: { a: () => AgentAction; f: FieldApi }) {
	const a = props.a;
	const t = () => a().type;
	const { str, set } = props.f;
	if (t() === "agent_run")
		return (
			<Field
				flex={1}
				value={str("job")}
				onChange={set("job")}
				placeholder="job id or label to fire (chaining)"
			/>
		);
	if (t() === "task_create")
		return (
			<>
				<Field
					flex={1}
					value={str("text")}
					onChange={set("text")}
					placeholder="task text → tasks space"
				/>
				<Row gap={6}>
					<Field
						width={110}
						value={str("due")}
						onChange={set("due")}
						placeholder="due (YYYY-MM-DD)"
					/>
					<Field
						width={90}
						value={str("priority")}
						onChange={set("priority")}
						placeholder="priority"
					/>
				</Row>
			</>
		);
	if (t() === "doc_write")
		return (
			<>
				<Field
					flex={1}
					value={str("title")}
					onChange={set("title")}
					placeholder="doc title (optional — names a new doc)"
				/>
				<Field
					flex={1}
					multiline
					value={str("text")}
					onChange={set("text")}
					placeholder="markdown to append → content/docs space"
				/>
			</>
		);
	// term_read / term_write
	return (
		<>
			<Field
				flex={1}
				value={str("session")}
				onChange={set("session")}
				placeholder="mux session id or name"
			/>
			{t() === "term_write" ? (
				<Field
					flex={1}
					value={str("data")}
					onChange={set("data")}
					placeholder="stdin to write (newline appended)"
				/>
			) : null}
		</>
	);
}
