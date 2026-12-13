import type { Signal } from "nsh";

// ---------------------------------------------------------------------------
// Voice quick-add — same SpeechRecognition pattern as chat-voice.ts: uses
// the platform API when the host exposes it (`SpeechRecognition` /
// `webkitSpeechRecognition` on globalThis). NSH/QuickJS ships neither, so
// the mic button renders an honest "n/a" state; where a runtime provides
// it, interim results stream into the quick-add draft.
// ---------------------------------------------------------------------------

interface Recognition {
	lang: string;
	interimResults: boolean;
	continuous: boolean;
	onresult:
		| ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
		| null;
	onend: (() => void) | null;
	onerror: (() => void) | null;
	start(): void;
	stop(): void;
}

type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
	const g = globalThis as Record<string, unknown>;
	const Ctor = (g.SpeechRecognition ?? g.webkitSpeechRecognition) as
		| RecognitionCtor
		| undefined;
	return typeof Ctor === "function" ? Ctor : null;
}

/// Whether this runtime can do speech recognition at all.
export function voiceSupported(): boolean {
	return recognitionCtor() !== null;
}

const sessions = new Map<string, Recognition>();

/// Toggle dictation into `draft`; `listening` mirrors the live session.
/// `scope` keys the session (pass `${winId}:${itemId}`) so two task lists
/// don't share one mic. Returns false when unsupported.
export function toggleVoice(
	scope: string,
	draft: Signal<string>,
	listening: Signal<boolean>,
): boolean {
	const existing = sessions.get(scope);
	if (existing) {
		existing.stop();
		sessions.delete(scope);
		listening.set(false);
		return true;
	}
	const Ctor = recognitionCtor();
	if (!Ctor) return false;
	const rec = new Ctor();
	rec.lang = "";
	rec.interimResults = true;
	rec.continuous = false;
	rec.onresult = (e) => {
		let text = "";
		for (let i = 0; i < e.results.length; i++) {
			const row = e.results[i];
			if (row?.[0]) text += row[0].transcript;
		}
		if (text.trim()) {
			const cur = draft().trimEnd();
			draft.set(cur ? `${cur} ${text.trim()}` : text.trim());
		}
	};
	const done = () => {
		sessions.delete(scope);
		listening.set(false);
	};
	rec.onend = done;
	rec.onerror = done;
	sessions.set(scope, rec);
	listening.set(true);
	try {
		rec.start();
	} catch {
		sessions.delete(scope);
		listening.set(false);
		return false;
	}
	return true;
}
