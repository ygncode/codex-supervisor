# Codex Supervisor for Pi

Supervise and manage multiple persistent interactive Codex CLI sessions running inside tmux.

## Features

- Polls supervised tmux panes concurrently every five seconds.
- Distinguishes active work, idle output, approval, trust and hook-review prompts, missing sessions, likely questions, and unresolved failures.
- Classifies only the live pane tail, so stale scrollback cannot control the current state.
- Wakes Pi automatically when Codex reports a completed turn, or after a waiting state has been stable for two polls. The wake is a hidden steering message, not a visible user message.
- Spawns Codex sessions with ownership metadata and a turn-complete signal, in a 200x50 pane.
- Closes validated completed managed sessions and records a closure audit entry.
- Auto-closes clean, unattached managed sessions after a 30-minute idle grace period.
- Previews legacy cleanup and requires interactive confirmation before closing anything.
- Requires interactive user confirmation before sending into a detected destructive, deployment, production, credential, or security-sensitive approval prompt.
- Sends multiline prompts as one bracketed paste through a mode-0600 temporary file and a per-send tmux buffer.
- Restores monitored sessions after Pi reloads or resumes.

## Requirements

- `pi`, `codex`, and `tmux` available in `PATH`
- Codex CLI signed in

Developed and tested against Codex CLI 0.174.0 and tmux 3.6a.

## Install

```bash
pi install git:github.com/ygncode/codex-supervisor
```

Restart Pi or run `/reload` after installation.

## Commands

```text
/codex-supervise                         # add an existing tmux session
/codex-supervise <session>               # monitor a named session
/codex-supervise status                  # show lifecycle status
/codex-supervise close <session>         # close a validated managed session
/codex-supervise cleanup                 # preview and confirm legacy cleanup
/codex-supervise stop <session>          # stop one monitor without closing it
/codex-supervise stop                    # stop all monitors
/codex-send <message>                    # send when one session is watched
/codex-send <session> :: <text>          # send to a named session
/codex-spawn [-m model] [-n name] [-d dir] [-e effort]
```

`/codex-spawn` uses the model and reasoning effort from `~/.codex/config.toml` when `-m` and `-e` are omitted. `-e` sets `model_reasoning_effort` for that session.

## `codex_supervisor` tool

The agent-facing tool supports:

- `list` — list tmux sessions and mark likely Codex sessions
- `start` — start background monitoring
- `status` — report state, ownership, attachment, failure, and auto-close information
- `capture` — inspect recent output
- `send` — submit a multiline response; sensitive approval prompts require interactive confirmation
- `spawn` — start a supervisor-managed Codex session; pass `text` to give it a first prompt on its command line, so it starts working without waiting for idle and a separate `send`. When the spawn `dir` is a linked git worktree (as `/swarm` and `/workon` create), the supervisor accepts Codex's folder-trust dialog for it, so that first prompt runs without a manual step. It only ever answers a trust dialog, never a command permission prompt.
- `close` — close one validated, idle managed session
- `cleanup` — preview eligible legacy sessions without deleting anything
- `stop` — stop monitoring without closing the tmux session

## How the end of a turn is detected

Spawned sessions are started with a `notify` program passed through `-c`. Codex runs it when a turn completes, and it writes a timestamp to the tmux pane option `@codex_agent_settled`. The supervisor reads that option on every poll.

Two details matter:

- Codex also reports its internal thread-title turn, which ends a few seconds into the first real turn. The supervisor therefore ignores the signal while the pane still shows `esc to interrupt`, and never starts the auto-close clock before the last time it saw the pane active.
- `notify` is used instead of a `Stop` hook because a hook passed on the command line opens a "Hooks need review" dialog on every start.

## Limit how many sessions it spawns

By default there is no limit. To cap how many Codex sessions one supervisor can
spawn, set `codexSupervisor.maxSessions`:

```json
{
  "codexSupervisor": { "maxSessions": 4 }
}
```

- **Everywhere:** put it in `~/.pi/agent/settings.json`.
- **One project:** put it in that project's `.pi/settings.json`. This overrides
  the global value.
- Only live sessions this supervisor spawned count; closing one frees a slot.
  Unset, `0` or anything other than a positive whole number means unlimited.

### Global limit across all supervisors

By default at most 6 spawned agents run at once across the Pi, Claude Code, Codex and
Antigravity supervisors together. To change that cap, set
`supervisors.maxSessions`:

```json
{
  "supervisors": { "maxSessions": 6 }
}
```

It counts every supervisor-spawned session still running in tmux on this
machine, whichever supervisor or Pi session spawned it. It applies on top of
the per-supervisor limit: a spawn fails if either limit is reached. Sessions you
started yourself do not count. The default is 6; set `0` to turn the global
limit off. Run `/reload` after changing it.

## Limits

- State detection is pattern matching on terminal text. It can misread a pane, so validate a worker's result before closing it.
- The `-c notify=...` flag replaces any `notify` program from your `config.toml` for spawned sessions only. Other Codex sessions are unaffected.
- Because of the `-c` override Codex runs without its shared background server and shows a startup warning (`⚠ 1 warning · f2 to view`). It is harmless.
- A folder Codex has not seen before opens on a trust prompt. The supervisor reports it as a permission prompt; it does not answer it for you.
- Sandbox and approval policy are whatever Codex is configured to use. With `approvals_reviewer = "auto_review"` Codex reviews most requests itself and rarely shows an approval prompt.

## Development

```bash
npm test
```

`fixtures/` holds real `tmux capture-pane` output from Codex CLI, used by `classifier.test.ts`.

## License

MIT
