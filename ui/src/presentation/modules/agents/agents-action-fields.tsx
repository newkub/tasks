import { Text } from "nsh";
import { Checkbox } from "nsh/base";
import { C, Plain, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { XActionFields } from "./agents-action-fields-x";
import type { AgentAction } from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Per-type field editors for the plan editor — one block per AgentAction
// variant, extracted from agents-plan.tsx to keep both files under the
// 250-line cap. `str`/`set` are the generic string-field accessors the
// action card builds from the action record.
// ---------------------------------------------------------------------------

export interface FieldApi {
	str: (k: string) => () => string;
	set: (k: string) => (v: string) => void;
	patch: (p: Record<string, unknown>) => void;
}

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

/// The field block for one action type; returns null for unknown types.
export function ActionFields(props: { a: () => AgentAction; f: FieldApi }) {
	const a = props.a;
	const t = () => a().type;
	const { str, set, patch } = props.f;
	// Cross-space + mux types live in agents-action-fields-x.tsx (line cap).
	if (
		t() === "agent_run" ||
		t() === "task_create" ||
		t() === "doc_write" ||
		t() === "term_read" ||
		t() === "term_write"
	)
		return <XActionFields a={a} f={props.f} />;
	return (
		<>
			{t() === "shell" ? (
				<>
					<Field
						flex={1}
						value={str("cmd")}
						onChange={set("cmd")}
						placeholder="command — e.g. git status"
					/>
					<Row gap={6}>
						<Field
							flex={1}
							value={str("args")}
							onChange={set("args")}
							placeholder="args (space-separated)"
						/>
						<Field
							flex={1}
							value={str("cwd")}
							onChange={set("cwd")}
							placeholder="cwd (optional)"
						/>
					</Row>
				</>
			) : null}
			{t() === "ai" ? (
				<>
					<Field
						flex={1}
						multiline
						value={str("prompt")}
						onChange={set("prompt")}
						placeholder="prompt for the model"
					/>
					<Field
						flex={1}
						value={str("system")}
						onChange={set("system")}
						placeholder="system prompt (optional)"
					/>
				</>
			) : null}
			{t() === "http" ? (
				<>
					<Row gap={6}>
						<Field
							width={72}
							value={str("method")}
							onChange={set("method")}
							placeholder="GET"
						/>
						<Field
							flex={1}
							value={str("url")}
							onChange={set("url")}
							placeholder="https://…"
						/>
					</Row>
					<Field
						flex={1}
						multiline
						value={str("body")}
						onChange={set("body")}
						placeholder="body (optional — POST/PUT/PATCH)"
					/>
					<Field
						flex={1}
						value={str("headers")}
						onChange={set("headers")}
						placeholder='headers — "Name: value" lines or "; "-separated'
					/>
				</>
			) : null}
			{t() === "fs_read" || t() === "fs_list" ? (
				<Field
					flex={1}
					value={str("path")}
					onChange={set("path")}
					placeholder={t() === "fs_list" ? "directory path" : "file path"}
				/>
			) : null}
			{t() === "fs_write" ? (
				<>
					<Field
						flex={1}
						value={str("path")}
						onChange={set("path")}
						placeholder="file path to write"
					/>
					<Field
						flex={1}
						multiline
						value={str("content")}
						onChange={set("content")}
						placeholder="content"
					/>
				</>
			) : null}
			{t() === "fs_remove" ? (
				<Row gap={8} style={{ alignItems: "center" }}>
					<Field
						flex={1}
						value={str("path")}
						onChange={set("path")}
						placeholder="path to remove"
					/>
					<Checkbox
						checked={!!(a() as { recursive?: boolean }).recursive}
						onChange={(e) => patch({ recursive: e.checked })}
					/>
					<Text style={{ fontSize: 10, color: C.dim }}>recursive</Text>
				</Row>
			) : null}
			{t() === "memory_get" ? (
				<Field
					flex={1}
					value={str("key")}
					onChange={set("key")}
					placeholder="memory key to read"
				/>
			) : null}
			{t() === "memory_set" ? (
				<>
					<Row gap={6}>
						<Field
							flex={1}
							value={str("key")}
							onChange={set("key")}
							placeholder="memory key"
						/>
						<Field
							flex={2}
							value={str("value")}
							onChange={set("value")}
							placeholder="value to store"
						/>
					</Row>
				</>
			) : null}
			{t() === "notify" ? (
				<Row gap={6}>
					<Field
						flex={1}
						value={str("title")}
						onChange={set("title")}
						placeholder="notification title"
					/>
					<Field
						flex={1}
						value={str("body")}
						onChange={set("body")}
						placeholder="body (optional)"
					/>
				</Row>
			) : null}
		</>
	);
}
