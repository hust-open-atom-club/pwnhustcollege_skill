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
   All helpers return non-zero on HTTP errors (including redirects) **and on business failures** — HTTP 200 with `{"success": false}`, or a flag status other than `correct`/`already_solved` — so check exit codes, not just output.
2. Discover dojos with plain `curl`: `curl -s https://pwn.cse.hust.edu.cn/dojos | grep -o '/dojo/[a-z0-9._-]*'` lists every dojo id (the page is server-rendered; verified 2026-11-30). If that grep returns no ids, the response was a client-rendered shell — fall back to a browser or a known dojo id (e.g. `welcome`, `pwntools`). When the API is unavailable, module ids can be scraped from `/<dojo>/` and challenge ids from the start form's `value=` on `/<dojo>/<module>/`. A prerequisite-locked dojo renders no module links, and `start_challenge` also rejects it with an explicit `success: false` error instead of `success`.
3. Fetch the solved list first (`list_solved`) so completed challenges can be filtered out (the list only contains challenges whose flags were actually submitted — having connected to or worked on a challenge before does not count as solved), then list the challenges of the target dojo/module (`list_challenges <dojo> <module>`, e.g. `welcome welcome`) and pick one together with the user. Each entry has both a string `id` (used to start) and a numeric `challenge_id` (used to submit), plus the description; the string `id` is the challenge slug (e.g. `teaching-level`), **not** the binary name in DESCRIPTION (`/challenge/pwntools-tutorials-level0.0`). On this deployment some `/me/` endpoints have intermittently redirected despite a valid token (see `references/platform-api.md`); if `list_solved` fails with a redirect error, continue without the filter rather than guessing (verified working 2026-11-14).
4. Ensure an SSH key pair exists (`ssh-keygen -t ed25519 -N "" -f <path>`; if the path differs from the exported `PWNHUST_KEY`, re-export it) and is uploaded (`upload_ssh_key <file-or-value>`). The platform stores **one key per account** (verified 2026-11-14: re-uploading the same value and uploading a second, brand-new key while another is held both fail with "SSH Key already in use"). If the upload fails with that error, the account already holds a key — get its current public-key value from the user (copyable from the web settings page), remove it with `remove_ssh_key <file-or-value>` (accepts the bare value too), then upload yours. Restore the user's key when done, and mind that SSH access is interrupted between the delete and the upload.
5. Start the challenge and wait for the container (`start_and_wait <dojo> <module> <challenge>`): the API returns within a second, then the helper probes SSH every 3 s and prints how long it waited. Starting replaces the account's current container (it can also be stopped explicitly with `stop_challenge`), so say so before starting when a session is already running.

Full endpoint details and deployment quirks: `references/platform-api.md`.

### Phase 1: Connection & Reconnaissance

1. Confirm the SSH key path with the user (default `~/.ssh/key`) and re-apply the authorization gate above — it applies to an already-running session too, so skipping Phase 0 does not skip it.
2. SSH into the platform: `ssh -tt -i <key_path> hacker@pwn.cse.hust.edu.cn` (`-tt` is required: some challenges check `SSH_TTY`).
   On Windows file sandboxes the OpenSSH client cannot be used at all (`ssh-keygen` writes a 0-byte public key, `icacls` refuses to change the ACL, `ssh.exe` fails on named pipes) and `curl` fails with schannel `SEC_E_NO_CREDENTIALS` — so the helpers in `scripts/platform_api.sh` cannot be used there either, since every request goes through `curl`. Drive the platform from plain Python instead: generate the key pair with `cryptography`, register the bare public-key value with `urllib.request` (`POST /pwncollege_api/v1/ssh_key`, body `{"ssh_key": "<ssh-ed25519 AAAA...>"}`), start the challenge with `urllib.request` on `POST /pwncollege_api/v1/docker`, and reach the container with `paramiko` (`Ed25519Key.from_private_key_file`). Do not call `start_and_wait` in that environment — it probes over SSH and can only fail after the full timeout. Use `pwn.cse.hust.edu.cn` as the host — a TLS hostname mismatch on `pwn.hust.college` is a local proxy artifact.
3. Read the challenge description: `cat /challenge/DESCRIPTION.md`, and determine the verification program path from it. If it names no path (common in the tutorial dojos — e.g. the level 1.0 brief only mentions `bypass_me`), list `ls -la /challenge` and pick the executable (tutorial binaries are `/challenge/pwntools-tutorials-level<X>.<Y>`); fall back to `/challenge/solve` only when nothing else matches. Refer to that path as `$TARGET` below.
4. Run automated reconnaissance against that path: `bash recon.sh <target-path>` (the script takes the binary path as its first argument). Fetch DESCRIPTION, `ls -la /challenge`, `file`, and any shipped `.c` in **one** SSH command (or `scp` the source and read it locally) — each extra SSH round trip costs seconds.
5. Present a structured analysis report to the user:
   - Binary type and architecture (from `file` and `readelf -h`)
   - Security protections (from `checksec`: canary, NX, PIE, RELRO)
   - Key functions (from `objdump -d` disassembly of main and notable functions)
   - Interesting strings (from `strings` output)

**Scripted or task challenges**: some dojos (e.g. git, and several welcome levels) verify the solution with a script or plain file operations instead of an exploit — if DESCRIPTION.md **or the verification program's own output** describes plain tasks to perform, follow those instructions directly (typical loop: run the program once, do what it says, run it again) and skip Phase 2 and Phase 3. The `setuid-backdoor` module works the same way: run the challenge binary (it makes some utility SUID, e.g. `/usr/bin/chmod`), then use that utility to read `/flag` (`/usr/bin/chmod +r /flag; cat /flag`).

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
- Capture the flag with `recvall()` plus the regex `pwn\.college\{[^}]*\}`. Do **not** trust the first `recvline()` after `sendlineafter(b"...> ", payload)`: the prompt's own trailing newline is still buffered, so that line is empty and the flag looks missing. Make the script fail loudly (non-zero exit) when the pattern never appears.

### Phase 4: Flag Submission

1. Display the captured flag clearly.
2. Submit it through the API (`submit_flag <challenge_id> "<flag>"`), using the **numeric** `challenge_id` from the challenges list. The helper exits non-zero unless the platform reports `correct` or `already_solved`, so a rejected flag never looks like a success.
3. Report the accepted status to the user. On failure the helper prints the platform error and the raw response body.
4. Remove the files you copied into `/home/hacker` yourself (e.g. `recon.sh`, `exploit.py`) **while the session is still running**: the directory persists into the next challenge, and once the container is stopped there is no session left to remove them from.
5. Stop the container when you are done: `stop_challenge` (DELETE /pwncollege_api/v1/docker) removes it immediately and keeps `/home/hacker`; it is idempotent, so calling it unconditionally is safe. Without it the container is replaced by the next `start_challenge` or expires after ~6 h of idling. Moving to another challenge automatically destroys the current container (one container per user).

## Using the Recon Script

The `scripts/recon.sh` script runs automated reconnaissance commands on the remote host and takes the target binary path as its first argument (default `/challenge/solve`):

```bash
# Copy and run on the remote host, passing the path from DESCRIPTION.md
scp -i ~/.ssh/key scripts/recon.sh hacker@pwn.cse.hust.edu.cn:/home/hacker/
ssh -i ~/.ssh/key hacker@pwn.cse.hust.edu.cn 'bash /home/hacker/recon.sh <target-path>'
```

The script executes: `file`, `checksec`, `readelf -h`, `objdump -d` (main + notable functions), `strings` (filtered), and `readelf` (sections/symbols if available).

## Platform API Quick Reference

The helpers in `scripts/platform_api.sh` wrap every endpoint; exact contracts,
quirks, and verification dates live in `references/platform-api.md`. The three
contracts that silently fail when guessed: start takes **string slugs**, submit
takes the **numeric `challenge_id`**, and every request (GET included) needs
both `Authorization: Token <token>` and `Content-Type: application/json`.

## Common Mistakes

- **Not loading the helpers**: `source scripts/platform_api.sh` and export `PWNHUST_TOKEN` / `PWNHUST_KEY` before calling any helper — they are shell functions, not standalone commands
- **Not reading DESCRIPTION first**: Always read `/challenge/DESCRIPTION.md` before analyzing — it often contains critical hints and names the verification program (`$TARGET`)
- **Wrong SSH key path**: Default is `~/.ssh/key`, but check user's actual key location
- **Connecting without authorization**: Confirm the user is authorized and get approval before any `ssh`, `scp`, or `start_and_wait` (which opens SSH itself)
- **Assuming amd64**: Always detect the binary architecture first; pwn.hust.college can use ARM/AArch64 as well as x86/x86_64
- **Assuming local tools**: All analysis runs on the remote host where tools are pre-installed — don't try to run checksec/pwntools locally
- **Skipping the decision gate**: Always confirm exploit strategy with user before generating code
- **Treating HTTP 200 as success**: the platform reports business failures as 200 + `{"success": false}`; the helpers parse the body and exit non-zero, so prefer them over hand-rolled `curl` calls
- **Missing Content-Type on GETs**: every API request must send both `Authorization: Token <TOKEN>` and `Content-Type: application/json`, or the token is silently ignored
- **Trusting "SSH Key already in use"**: the platform stores one key per account; that error means the account already holds a key (whatever its value) — remove it first, then upload
- **Dropping `-tt` from ssh**: non-interactive sessions have no `SSH_TTY` and some challenges refuse to run
- **Mixing up the two challenge ids**: docker start takes the string `id`, flag submission takes the numeric `challenge_id`
- **Confusing the challenge slug with the binary name**: start takes the slug (`teaching-level`), not the `/challenge/...` path printed in DESCRIPTION (`/challenge/pwntools-tutorials-level0.0`) — read the slug from `list_challenges` or the start form, never from `challenge_path`
- **Trusting the first `recvline()` after a prompt**: `sendlineafter(b"...> ", payload)` stops before the prompt's newline, so the next `recvline()` returns an empty line; read with `recvall()` and extract `pwn.college{...}` with a regex, and fail loudly when it is absent
- **Connecting immediately after start**: the container needs a few seconds (sometimes ~20 s) to accept SSH; `start_and_wait` polls until it is reachable, so use it instead of a fixed sleep
- **Trusting `current_challenge`'s module field**: challenge slugs repeat across modules (`level-3-0` exists in both `pwntools` and `setuid-backdoor`), and the API resolves the module by slug, so it can report the wrong one — check the container's `/challenge/DESCRIPTION.md` and files instead of restarting on a mismatch
- **Assuming `/challenge/solve`**: the verification program path comes from DESCRIPTION.md, or from `ls /challenge` when the brief names none (the git dojo uses `/challenge/check`, the tutorial dojos use `/challenge/pwntools-tutorials-level<X>.<Y>`); thread `$TARGET` through every phase
- **Re-solving finished challenges**: fetch the solved list first to filter out what the account already completed (skip the filter if `list_solved` errors on this deployment)
- **Overlooking locked dojos**: a landing page without module links means the dojo has a prerequisite; pick another dojo
- **Trusting a stale solved list**: query the solved list at selection time and match by numeric id; challenge organization changes over time

Note: `challenge_ssh` disables SSH host-key checking because challenge containers are throwaway. This is a deliberate tradeoff for this platform, not a pattern to copy for production hosts.
