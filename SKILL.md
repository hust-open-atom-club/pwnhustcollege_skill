---
name: pwnhustcollege
description: Use only for authorized pwn/binary exploitation challenges on pwn.hust.college when the user explicitly wants help connecting to that platform, analyzing /challenge/solve, or generating an exploit for that platform's CTF environment.
---

# pwnhustcollege Skill

## Overview

Automates solving authorized binary exploitation challenges on pwn.hust.college. Connects via SSH after authorization and key-path confirmation, analyzes challenge binaries, identifies vulnerabilities, and generates pwntools exploits — pausing at key decision points for user confirmation.

## Platform Context

- SSH: `ssh -tt -i ~/.ssh/key hacker@pwn.cse.hust.edu.cn`
- Challenge binary: commonly `/challenge/solve`, but the actual path is whatever `/challenge/DESCRIPTION.md` says (e.g. the git dojo verifies with `/challenge/check`); below this is referred to as `$TARGET`
- Description: `/challenge/DESCRIPTION.md`
- Flag: `/flag`
- Home: `/home/hacker` (persistent across challenges)
- Pre-installed: pwntools, pwndbg, gdb, gef, radare2, ghidra, strace, checksec
- REST API: start challenges and submit flags without a browser — see `references/platform-api.md` and `scripts/platform_api.sh`

## When to Use

- User explicitly mentions an authorized pwn.hust.college challenge
- User needs binary exploitation help for a challenge on pwn.hust.college
- User wants to SSH into pwn.hust.college and analyze its challenge binary

## Workflow

**Authorization gate (applies to every session):** confirm the user is authorized to access the pwn.hust.college challenge and request approval **before** any remote access — `ssh`, `scp`, or the helpers that open SSH (`start_and_wait`, `challenge_ssh`). This gate is deliberately outside Phase 0, because Phase 0 is skipped when a session is already running.

### Phase 0: Select and Start a Challenge via API

Skip this phase only if a challenge session is already running (check with `current_challenge` — it returns HTTP 200 with `"success": false` when no session is running, so inspect the body, not just the exit code). Local prerequisites: `curl`, `python3`, `ssh`.

1. Load the API helpers and set credentials (shell variables only — never in files or logs):
   ```bash
   source scripts/platform_api.sh
   export PWNHUST_TOKEN="ctfd_..."      # created once at https://pwn.cse.hust.edu.cn/settings#tokens
   export PWNHUST_KEY="$HOME/.ssh/key"  # private key; created in step 4 if not present yet
   ```
   All helpers return non-zero on HTTP errors (including redirects) — check exit codes, do not treat empty output as success.
2. Discover dojos from the web page `https://pwn.cse.hust.edu.cn/dojos` (there is no list API; the page is JavaScript-rendered, so plain `curl` sees no dojo links — use a browser or ask the user). If browsing is not available, fall back to known dojo/module ids (e.g. `welcome welcome`, `pwntools`). Lock detection also needs a browser (the JS-rendered landing page); without one, probe with `start_challenge` — a prerequisite-locked dojo returns an explicit error instead of `success`, and `list_challenges` still lists what to pick from.
3. Fetch the solved list first (`list_solved`) so completed challenges can be filtered out (the list only contains challenges whose flags were actually submitted — having connected to or worked on a challenge before does not count as solved), then list the challenges of the target dojo/module (`list_challenges <dojo> <module>`, e.g. `welcome welcome`) and pick one together with the user. Each entry has both a string `id` (used to start) and a numeric `challenge_id` (used to submit), plus the description. On this deployment some `/me/` endpoints have intermittently redirected despite a valid token (see `references/platform-api.md`); if `list_solved` fails with a redirect error, continue without the filter rather than guessing (verified working 2026-11-14).
4. Ensure an SSH key pair exists (`ssh-keygen -t ed25519 -N "" -f <path>`; if the path differs from the exported `PWNHUST_KEY`, re-export it) and is uploaded (`upload_ssh_key <file-or-value>`). The platform stores **one key per account** (verified 2026-11-14: re-uploading the same value and uploading a second, brand-new key while another is held both fail with "SSH Key already in use"). If the upload fails with that error, the account already holds a key — get its current public-key value from the user (copyable from the web settings page), remove it with `remove_ssh_key <file-or-value>` (accepts the bare value too), then upload yours. Restore the user's key when done, and mind that SSH access is interrupted between the delete and the upload.
5. Start the challenge and wait for the container (`start_and_wait <dojo> <module> <challenge>`): the API returns within a second, SSH becomes connectable after ~20 s.

Full endpoint details and deployment quirks: `references/platform-api.md`.

### Phase 1: Connection & Reconnaissance

1. Confirm the SSH key path with the user (default `~/.ssh/key`) and re-apply the authorization gate above — it applies to an already-running session too, so skipping Phase 0 does not skip it.
2. SSH into the platform: `ssh -tt -i <key_path> hacker@pwn.cse.hust.edu.cn` (`-tt` is required: some challenges check `SSH_TTY`)
3. Read the challenge description: `cat /challenge/DESCRIPTION.md`, and determine the verification program path from it. Refer to that path as `$TARGET` in everything below; only fall back to `/challenge/solve` if the description names no path.
4. Run automated reconnaissance against that path: `bash recon.sh <target-path>` (the script takes the binary path as its first argument).
5. Present a structured analysis report to the user:
   - Binary type and architecture (from `file` and `readelf -h`)
   - Security protections (from `checksec`: canary, NX, PIE, RELRO)
   - Key functions (from `objdump -d` disassembly of main and notable functions)
   - Interesting strings (from `strings` output)

**Scripted or task challenges**: some dojos (e.g. git, and several welcome levels) verify the solution with a script or plain file operations instead of an exploit — if DESCRIPTION.md **or the verification program's own output** describes plain tasks to perform, follow those instructions directly (typical loop: run the program once, do what it says, run it again) and skip Phase 2 and Phase 3.

### Phase 2: Vulnerability Analysis

Note: task-type challenges never reach this phase. To exercise the exploit workflow end to end, pick an input-construction challenge (e.g. the `pwntools` dojo's `teaching-level`/`packing-*`, where the binary compares your input against constants); the `elf` module's levels are read-and-submit analysis tasks that do not need Phase 3. Also check `/challenge` for a shipped `.c` source first — it is a legitimate shortcut for Phase 2 analysis.

Based on reconnaissance data, identify the vulnerability type by matching patterns from `references/pwn-patterns.md`:

First determine the target architecture from `file $TARGET`, `readelf -h $TARGET`, or `ELF('$TARGET').arch`. The platform may serve x86, x86_64, ARM, or AArch64 binaries. Do not assume amd64; select packing, calling convention, gadgets, shellcode, and pwntools `context` from the detected architecture.

Common patterns to check:
- **ret2win**: A win function exists (e.g. `win`, `flag`, `shell`, `cat_flag`) + stack overflow
- **ROP**: No win function, NX enabled, need to chain gadgets
- **Format string**: `printf(user_input)` pattern (no format string argument)
- **Shellcode**: NX disabled + writable + executable memory region
- **Bypass canary**: Canary present + leak primitive available

Present the finding with:
- Vulnerability type and confidence
- Supporting evidence (disassembly snippet, offset calculation)
- Proposed exploit strategy

**This is the key decision gate.** If none of the cataloged patterns matches (common on this platform's beginner dojos, where the real type is often an input-validation bypass), state your own classification and strategy instead and send that for confirmation. Ask the user to confirm the strategy before proceeding.

### Phase 3: Exploit Generation

Generate a pwntools exploit script based on the confirmed vulnerability type:

- Start from `scripts/exploit_template.py`, passing the target path (`python3 exploit_template.py <target-path>`); the template reads it from `sys.argv[1]`
- Keep `context.binary = ELF(<target>)` so pwntools selects the detected architecture and word size
- Adapt for the specific vulnerability:
  - **ret2win**: Calculate padding offset → pack win function address with `p32` or `p64` according to `elf.bits`
  - **ROP**: Find architecture-appropriate gadgets with pwntools `ROP(elf)`, `ROPgadget`, or `ropper`; do not reuse amd64-only gadgets such as `pop rdi; ret` on ARM
  - **Format string**: Determine offset on stack → craft `%n` write payload with address sizes matching `elf.bits`
  - **Shellcode**: Generate shellcode with pwntools `shellcraft` for the detected `context.arch`
- Write the exploit script to `/home/hacker/exploit.py` on the remote host
- Execute with `python3 /home/hacker/exploit.py`
- Capture the flag from output

### Phase 4: Flag Submission

1. Display the captured flag clearly.
2. Submit it through the API (`submit_flag <challenge_id> "<flag>"`), using the **numeric** `challenge_id` from the challenges list.
3. Check the response: `data.status == "correct"` means solved; `already_solved` also counts as solved (it was completed earlier). Report the status to the user.
4. There is no API to stop the current container; it is replaced by the next `start_challenge` and expires on its own. Moving to another challenge automatically destroys the current container (one container per user); `/home/hacker` persists — including files you copied there yourself (e.g. `recon.sh`, `exploit.py`); remove them if you do not want them kept.

## Using the Recon Script

The `scripts/recon.sh` script runs automated reconnaissance commands on the remote host and takes the target binary path as its first argument (default `/challenge/solve`):

```bash
# Copy and run on the remote host, passing the path from DESCRIPTION.md
scp -i ~/.ssh/key scripts/recon.sh hacker@pwn.cse.hust.edu.cn:/home/hacker/
ssh -i ~/.ssh/key hacker@pwn.cse.hust.edu.cn 'bash /home/hacker/recon.sh <target-path>'
```

The script executes: `file`, `checksec`, `readelf -h`, `objdump -d` (main + notable functions), `strings` (filtered), and `readelf` (sections/symbols if available).

## Platform API Quick Reference

Verified against the live pwn.cse.hust.edu.cn deployment (2026-11-09). Use
these exact contracts when automating challenge startup, SSH key management,
or flag submission — plausible-looking variants (PUT endpoints, `key` field,
numeric ids) silently fail or mislead.

All calls take the CTFd access token (Settings → Access Tokens) as
`Authorization: Token <token>` with `Content-Type: application/json`.

- **Start a challenge container**: `POST /pwncollege_api/v1/docker` with
  `{"dojo": "<dojo-id>", "module": "<module-id>", "challenge": "<challenge-name>", "practice": false}`.
  Field names carry **no** `_id` suffix and the values are the *string ids*
  from dojo URLs — a numeric CTFd challenge id is silently ignored
  (`"Invalid challenge"`). Success returns `{"success": true}` in 1-2 s.
- **Upload an SSH public key**: `POST /pwncollege_api/v1/ssh_key` with
  `{"ssh_key": "<public key>"}`. The field is `ssh_key` (not `key`), and the
  stored value is regex-stripped of its trailing comment — send the bare key
  (`ssh-ed25519 AAAA…` without `user@host`), or the matching DELETE below
  will not find it.
- **Delete an SSH public key**: `DELETE /pwncollege_api/v1/ssh_key` with the
  same `{"ssh_key": "<bare value>"}`. Beware: a POST with a wrong/missing
  field inserts an empty record and fails with a misleading
  `"SSH Key already in use"`.
- **Submit a flag**: `POST /api/v1/challenges/attempt` with
  `{"challenge_id": <numeric id>, "submission": "<flag>"}`.
- **CAS deployment quirk**: on the HUST CAS build several GET endpoints
  (e.g. `/api/v1/users/me`, `/pwncollege_api/v1/dojos`) 302-redirect to the
  login page even with a valid token, while POST endpoints authenticate
  normally. Scrape the HTML pages for dojo/challenge listings instead.

## Common Mistakes

- **Not loading the helpers**: `source scripts/platform_api.sh` and export `PWNHUST_TOKEN` / `PWNHUST_KEY` before calling any helper — they are shell functions, not standalone commands
- **Not reading DESCRIPTION first**: Always read `/challenge/DESCRIPTION.md` before analyzing — it often contains critical hints and names the verification program (`$TARGET`)
- **Wrong SSH key path**: Default is `~/.ssh/key`, but check user's actual key location
- **Connecting without authorization**: Confirm the user is authorized and get approval before any `ssh`, `scp`, or `start_and_wait` (which opens SSH itself)
- **Assuming amd64**: Always detect the binary architecture first; pwn.hust.college can use ARM/AArch64 as well as x86/x86_64
- **Assuming local tools**: All analysis runs on the remote host where tools are pre-installed — don't try to run checksec/pwntools locally
- **Skipping the decision gate**: Always confirm exploit strategy with user before generating code
- **Treating empty API output as success**: helpers return non-zero on HTTP errors and redirects — check exit codes, not just output
- **Missing Content-Type on GETs**: every API request must send both `Authorization: Token <TOKEN>` and `Content-Type: application/json`, or the token is silently ignored
- **Trusting "SSH Key already in use"**: the platform stores one key per account; that error means the account already holds a key (whatever its value) — remove it first, then upload
- **Dropping `-tt` from ssh**: non-interactive sessions have no `SSH_TTY` and some challenges refuse to run
- **Mixing up the two challenge ids**: docker start takes the string `id`, flag submission takes the numeric `challenge_id`
- **Connecting immediately after start**: the container needs ~20 s to initialize; retry instead of assuming failure
- **Assuming `/challenge/solve`**: the verification program path comes from DESCRIPTION.md (the git dojo uses `/challenge/check`); thread `$TARGET` through every phase
- **Re-solving finished challenges**: fetch the solved list first to filter out what the account already completed (skip the filter if `list_solved` errors on this deployment)
- **Overlooking locked dojos**: a landing page without module links means the dojo has a prerequisite; pick another dojo
- **Trusting a stale solved list**: query the solved list at selection time and match by numeric id; challenge organization changes over time

Note: `challenge_ssh` disables SSH host-key checking because challenge containers are throwaway. This is a deliberate tradeoff for this platform, not a pattern to copy for production hosts.
