import { createHash } from "node:crypto";

export type CodexPaneStatus = "active" | "idle" | "permission" | "missing";

export interface PaneClassification {
  status: CodexPaneStatus;
  dangerous: boolean;
  question: boolean;
  unresolvedFailure: boolean;
  codexLike: boolean;
  fingerprint: string;
  excerpt: string;
}

const ANSI = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\))/g;
// "• Working (9s • esc to interrupt)" is shown for the whole turn.
const ACTIVE = /esc to interrupt/i;
// Approval, folder-trust, and hook-review dialogs. Each ends with a key hint
// line; the numbered "› 1." row is the highlighted first option.
const PERMISSION = /(?:would you like to (?:run|make|apply)\b|press enter to confirm or esc to cancel|trust this folder\?|hooks need review|needs review before it can run|enter (?:continue|confirm)\s+·\s+esc (?:back|skip)|^\s*›\s*1\.\s+(?:yes|trust|review|allow)\b)/im;
const DANGEROUS = /(?:\brm\s+-[^\n]*r|\bsudo\b|\bgit\s+(?:push|reset\s+--hard|clean\s+-f)|\b(?:ssh|scp|rsync)\b|\b(?:deploy|production|staging)\b|\b(?:drop|truncate|delete)\s+(?:database|table|from)\b|\b(?:migrate|migration|artisan)\b|\.env\b|secret|credential|token|password)/i;
const QUESTION = /(?:\?\s*$|please (?:choose|confirm)|which (?:option|approach)|would you like|should i|need your (?:input|decision))/im;
const UNRESOLVED_FAILURE = /(?:\b(?:tests?|build|typecheck|lint|migration|deployment)\s+(?:has\s+)?failed\b|\bfailed\s+(?:tests?|build|typecheck|lint|migration|deployment)\b|\bcommand\s+(?:failed|exited)\s+(?:with\s+)?(?:code|status)\s*[1-9]\d*\b|\b(?:task|work|implementation)\s+(?:is\s+)?(?:blocked|incomplete|not\s+complete)\b|\b(?:unable|could not|cannot)\s+to\s+complete\b|\bunresolved\s+(?:failure|error|issue)\b)/im;
const CODEX_LIKE = /(?:openai codex|ask codex to do anything|←\s*for agents\s+·\s+\? for shortcuts|\(\d+[smh](?:\s+\d+[smh])?\s+•\s+esc to interrupt\)|tell codex what to do differently)/im;

export function cleanPane(raw: string): string {
  return raw
    .replace(ANSI, "")
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .trim();
}

function isChrome(line: string, previous: string | undefined): boolean {
  const text = line.trim();
  if (!text) return true;
  if (/^[─━═]+$/.test(text)) return true;
  // The startup logo is drawn in Braille block characters.
  if (/^[\u2800-\u28ff\s]+$/.test(text)) return true;
  // Key-hint footer, with an optional warning counter on the right.
  if (/^←\s*for agents\b/.test(text)) return true;
  // Empty input box placeholder.
  if (/^›\s*ask codex to do anything$/i.test(text)) return true;
  // Status line "<model> <effort> · <cwd> · <thread title>". It sits directly
  // above the key-hint footer and can contain any words from the path or
  // title, so it must not reach the failure or sensitive-command checks.
  if (previous !== undefined && /^[─━═]+$/.test(previous.trim()) && /^\S.*\s·\s(?:~|\/)/.test(text)) return true;
  return false;
}

export function classifyPane(raw: string, exists = true): PaneClassification {
  if (!exists) {
    return {
      status: "missing",
      dangerous: false,
      question: false,
      unresolvedFailure: false,
      codexLike: false,
      fingerprint: "missing",
      excerpt: "tmux session does not exist",
    };
  }

  const cleaned = cleanPane(raw);
  const liveLines = cleaned.split("\n");
  const content = liveLines.filter((line, index) => !isChrome(line, liveLines[index - 1]));
  const excerpt = content.slice(-80).join("\n").slice(-12_000);
  // capture-pane includes scrollback. Only the live tail should decide whether
  // Codex is currently active or waiting at a permission prompt.
  const stateWindow = liveLines.slice(-16).join("\n");
  const outcomeWindow = content.slice(-24).join("\n");
  const permission = PERMISSION.test(stateWindow);
  const active = !permission && ACTIVE.test(stateWindow);
  const status: CodexPaneStatus = permission ? "permission" : active ? "active" : "idle";
  const unresolvedFailure = status === "idle" && UNRESOLVED_FAILURE.test(outcomeWindow);
  const stableText = excerpt
    .replace(/\(\d+[smh](?:\s+\d+[smh])?\s+•/g, "(elapsed •")
    .replace(/^\s*└ Tip:.*$/gm, "");
  const fingerprint = createHash("sha256").update(`${status}\n${stableText}`).digest("hex").slice(0, 20);

  return {
    status,
    dangerous: permission && DANGEROUS.test(outcomeWindow),
    question: permission || QUESTION.test(outcomeWindow),
    unresolvedFailure,
    codexLike: CODEX_LIKE.test(cleaned),
    fingerprint,
    excerpt,
  };
}
