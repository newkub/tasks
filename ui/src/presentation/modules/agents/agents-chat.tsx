import { signal, Text, View } from "nsh";
import { type AiMessage, aiComplete } from "../../../../../../../packages/app-sdk/src/infra/ai";
import { appData, setAppData } from "../../../../../../../packages/app-sdk/src/infra/app-data";
import { openUrl } from "../../../../../../../packages/app-sdk/src/config/nav";
import { spaceItems } from "../../../../../../../packages/app-sdk/src/infra/space-items";
import {
	Btn,
	C,
	type ChatMsg,
	ChatPanel,
	Col,
	Hint,
	Row,
} from "../../../../../../../packages/app-sdk/src/shared/ui";
import { useWin } from "../../../../../../../packages/app-sdk/src/infra/win";
import { jobOf, metaOf } from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Agent chat — Telegram-style DM with one job. Messages persist per
// (window, space, item) in the prefs blob (`appdata:…:chat`); each send
// is one `ai.complete` call whose system prompt is the job's persona plus
// a compact run-context tail (status, last log lines, memory keys). The
// agent's avatar glyph + name head the thread like a chat header.
// ---------------------------------------------------------------------------

const MAX_KEEP = 200;
const MAX_SEND = 24;

function loadChat(w: string, s: string, i: string) {
	return appData<ChatMsg[]>(w, s, i, "chat", []);
}

function pushMsg(w: string, s: string, i: string, m: ChatMsg) {
	const cur = loadChat(w, s, i)();
	const next = [...cur, m];
	setAppData(w, s, i, "chat", next.slice(-MAX_KEEP));
}

/// System prompt for the DM: persona first, then live job context so the
/// agent can answer about its own runs.
function systemFor(w: string, s: string, i: string, name: string): string {
	const meta = metaOf(w, s, i)();
	const job = jobOf(w, s, i)();
	const persona = meta.persona?.trim();
	const tail = job.log.slice(-8).join("\n");
	return [
		persona || `You are ${name}, an autonomous job agent.`,
		`You are chatting with your operator inside the Wrikka Agents app. Job "${name}" status: ${job.status}.`,
		tail ? `Recent run log:\n${tail}` : "",
		"Keep replies short and concrete. You cannot run tools from chat — suggest plan actions instead.",
	]
		.filter(Boolean)
		.join("\n\n");
}

export function AgentChat(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const win = useWin();
	const chat = loadChat(w, s, i);
	const busy = signal(false);
	const err = signal("");
	const name = () =>
		spaceItems(w, s)().items.find((x) => x.id === i)?.label ?? "agent";
	const avatar = () => metaOf(w, s, i)().avatar?.trim() || "◈";

	const send = async (text: string) => {
		if (busy()) return;
		err.set("");
		pushMsg(w, s, i, { role: "user", text, ts: Date.now() });
		busy.set(true);
		const history: AiMessage[] = chat()
			.slice(-MAX_SEND)
			.filter((m) => m.role !== "sys")
			.map((m) => ({
				role: m.role === "user" ? "user" : "assistant",
				content: m.text,
			}));
		const r = await aiComplete(win, {
			messages: [
				{ role: "system", content: systemFor(w, s, i, name()) },
				...history,
			],
		});
		busy.set(false);
		const reply = r.message?.content?.trim();
		if (reply) pushMsg(w, s, i, { role: "agent", text: reply, ts: Date.now() });
		else
			err.set(
				r.error ??
					(r.message?.tool_calls?.length
						? "agent requested tools — not supported in chat"
						: "empty reply"),
			);
	};

	return (
		<Col style={{ flex: 1, minHeight: 0 }}>
			{/* Chat header — avatar + name, Telegram-style. */}
			<Row
				style={{
					paddingHorizontal: 12,
					paddingVertical: 8,
					gap: 8,
					alignItems: "center",
					borderBottomWidth: 1,
					borderBottomColor: C.border,
					backgroundColor: C.panel,
					flexShrink: 0,
				}}
			>
				<View
					style={{
						width: 28,
						height: 28,
						borderRadius: 14,
						backgroundColor: C.elevated,
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<Text style={{ fontSize: 14, color: C.primary }}>{avatar()}</Text>
				</View>
				<Col style={{ flex: 1, minWidth: 0 }}>
					<Text
						style={{
							numberOfLines: 1,
							fontSize: 12,
							fontWeight: "700",
							color: C.fg,
						}}
					>
						{name()}
					</Text>
					<Row gap={8} style={{ alignItems: "center" }}>
						<Text style={{ fontSize: 10, color: C.dim }}>
							{busy() ? "typing…" : "agent chat"}
						</Text>
						{metaOf(w, s, i)().email ? (
							<Text style={{ fontSize: 9, color: C.muted, numberOfLines: 1 }}>
								✉ {metaOf(w, s, i)().email}
							</Text>
						) : null}
						{metaOf(w, s, i)().site ? (
							<Btn
								label="site ↗"
								small
								onPress={() => {
									const url = metaOf(w, s, i)().site;
									if (url) openUrl(win, url);
								}}
							/>
						) : null}
					</Row>
				</Col>
				{chat().length > 0 ? (
					<Btn
						label="Clear"
						small
						onPress={() => setAppData(w, s, i, "chat", [])}
					/>
				) : null}
			</Row>
			<ChatPanel
				items={chat}
				busy={busy}
				onSend={(t) => void send(t)}
				placeholder={`Message ${name()}…`}
				empty={`Say hi to ${name()} — it answers as its persona${metaOf(w, s, i)().persona ? " (set in JOB META)" : ""}.`}
				typing="typing…"
				error={err}
				footer={
					<Hint text="persona comes from JOB META ↓ — the agent answers with its system prompt + last run log" />
				}
			/>
		</Col>
	);
}
