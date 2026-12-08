import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyPane } from "./classifier";

// Fixtures are real `tmux capture-pane` output from Codex CLI 0.174.0.
const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => readFileSync(join(here, "fixtures", `${name}.txt`), "utf8");

const idleFresh = classifyPane(fixture("idle-fresh"));
assert.equal(idleFresh.status, "idle");
assert.equal(idleFresh.codexLike, true);
assert.equal(idleFresh.question, false);
// The Braille startup logo is chrome, not content.
assert.doesNotMatch(idleFresh.excerpt, /[\u2801-\u28ff]/);

const working = classifyPane(fixture("working"));
assert.equal(working.status, "active");

const background = classifyPane(fixture("working-background"));
assert.equal(background.status, "active");

const done = classifyPane(fixture("idle-done"));
assert.equal(done.status, "idle");
assert.equal(done.question, false);
assert.equal(done.unresolvedFailure, false);
assert.match(done.excerpt, /The file contains/);
assert.doesNotMatch(done.excerpt, /for shortcuts|Ask Codex to do anything/);

const permission = classifyPane(fixture("permission"));
assert.equal(permission.status, "permission");
assert.equal(permission.question, true);
assert.equal(permission.dangerous, false);

const trust = classifyPane(fixture("trust"));
assert.equal(trust.status, "permission");
assert.equal(trust.dangerous, false);

const hookReview = classifyPane(fixture("hook-review"));
assert.equal(hookReview.status, "permission");

const dangerous = classifyPane(fixture("permission").replaceAll("printf 'hi' > made2.txt", "git push origin main"));
assert.equal(dangerous.status, "permission");
assert.equal(dangerous.dangerous, true);

// The elapsed counter must not change the fingerprint.
const frameA = classifyPane("• Working (5s • esc to interrupt)\n────\n› Ask Codex to do anything\n────\n  GPT high · /work\n  ← for agents · ? for shortcuts");
const frameB = classifyPane("• Working (9s • esc to interrupt)\n────\n› Ask Codex to do anything\n────\n  GPT high · /work\n  ← for agents · ? for shortcuts");
assert.equal(frameA.status, "active");
assert.equal(frameA.fingerprint, frameB.fingerprint);

// The status line shows the folder and thread title. Their words must not
// be read as a failure or a question.
const titled = classifyPane("• Done.\n────\n› Ask Codex to do anything\n────\n  GPT high · /work/deploy-production · Why did the build failed?\n  ← for agents · ? for shortcuts");
assert.equal(titled.status, "idle");
assert.equal(titled.unresolvedFailure, false);
assert.equal(titled.question, false);

const question = classifyPane("• I found two valid approaches. Which option should I use?\n────\n› Ask Codex to do anything\n────\n  GPT high · /work\n  ← for agents · ? for shortcuts");
assert.equal(question.status, "idle");
assert.equal(question.question, true);

const failed = classifyPane("• Command exited with code 1\n────\n› Ask Codex to do anything\n────\n  GPT high · /work\n  ← for agents · ? for shortcuts");
assert.equal(failed.unresolvedFailure, true);

// Old activity and permission prompts in scrollback must not override the live tail.
const stale = classifyPane(`• Working (5s • esc to interrupt)\nWould you like to run the following command?\n› 1. Yes, proceed (y)\n${Array.from({ length: 18 }, (_, index) => `completed line ${index + 1}`).join("\n")}\n• Done.\n────\n› Ask Codex to do anything\n────\n  GPT high · /work\n  ← for agents · ? for shortcuts`);
assert.equal(stale.status, "idle");
assert.equal(stale.dangerous, false);

assert.equal(classifyPane("", false).status, "missing");
assert.equal(classifyPane("$ ls\nfile.txt\n$").codexLike, false);

console.log("codex classifier tests passed");
