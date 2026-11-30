# pwnhustcollege_skill

DeepSeek Harness skill for authorized pwn/binary exploitation challenges on pwn.hust.college.

## Description

`pwnhustcollege_skill` helps DeepSeek Harness work through authorized pwn.hust.college challenges end to end. It guides DeepSeek Harness to connect to the platform over SSH, read the challenge description, run binary reconnaissance, identify likely vulnerability patterns, and generate a pwntools exploit for the verification program the description names (commonly `/challenge/solve`).

The skill is designed for the pwn.hust.college environment, where analysis tools such as pwntools, gdb, pwndbg, gef, radare2, ghidra, strace, and checksec are available on the remote host. It also handles architecture-aware exploit generation, including x86, x86_64, ARM, and AArch64 binaries.

## What It Does

- Confirms authorization and SSH key path before connecting to the platform.
- Starts challenges and submits flags through the platform REST API (`scripts/platform_api.sh` shell helpers).
- Reads `/challenge/DESCRIPTION.md` and targets the verification program it names, not a hardcoded path.
- Runs reconnaissance with `file`, `checksec`, `readelf`, `objdump`, `strings`, and symbol inspection.
- Uses bundled pwn pattern references to classify common vulnerabilities.
- Generates architecture-aware pwntools exploit code using the detected ELF architecture and word size.

## Requirements

- DeepSeek Harness with local skills support.
- Node.js 18 or newer for `npm install --global`.
- Local `curl`, `python3`, and `ssh` for the API helpers.
- SSH access to `hacker@pwn.cse.hust.edu.cn`.
- Permission to work on the target pwn.hust.college challenge.

## Install

Install the package globally, then run its installer:

```bash
npm install --global @hust-open-atom-club/pwnhustcollege-skill
pwnhustcollege-skill install
```

The package is published on npm as [`@hust-open-atom-club/pwnhustcollege-skill`](https://www.npmjs.com/package/@hust-open-atom-club/pwnhustcollege-skill).

To install directly from the GitHub repository instead:

```bash
npm install --global github:hust-open-atom-club/pwnhustcollege_skill
pwnhustcollege-skill install
```

This installs the skill into:

```text
${DSH_HOME:-$HOME/.dsh}/skills/pwnhustcollege
```

To install to a custom skill directory:

```bash
pwnhustcollege-skill install --path /path/to/skills/pwnhustcollege
```

Because the package is a plain skill, `--path` also installs it into the skills directory of any other skill-capable agent.

Restart DeepSeek Harness after installation so the skill metadata is reloaded.

If your global npm prefix is not writable by the current user, point npm at a user-level prefix first (`npm config set prefix ~/.local`) and add its `bin` directory to `PATH`.

Running `pwnhustcollege-skill` without `install` only prints usage and does not modify your skills directory.

## DeepSeek Harness plugin

The skill is also packaged as a DeepSeek Harness plugin, which registers the same `pwnhustcollege` skill directly from the package:

```bash
dsh plugin --profile desktop add @hust-open-atom-club/dsh-plugin-pwnhustcollege
```

Or open **Plugins → Add plugin** in DSH and install `@hust-open-atom-club/dsh-plugin-pwnhustcollege`. The plugin lives in [`hust-open-atom-club/dsh-plugin-pwnhustcollege`](https://github.com/hust-open-atom-club/dsh-plugin-pwnhustcollege) and bundles this repository's `SKILL.md`, `scripts/`, and `references/` under `assets/pwnhustcollege/`.

Install either the plain skill or the plugin, not both: a skill directory at `${DSH_HOME:-$HOME/.dsh}/skills/pwnhustcollege` shadows the plugin's copy of the same skill name.

This repository stays the source of truth for the skill content. When `SKILL.md`, `scripts/`, or `references/` change here, copy them into the plugin repository's `assets/pwnhustcollege/`, bump the plugin version, and publish a plugin release.

## Manual Install

From this repository, install into the default DeepSeek Harness skills directory:

```bash
mkdir -p "${DSH_HOME:-$HOME/.dsh}/skills/pwnhustcollege"
rsync -a --delete \
  --exclude '.git' \
  --exclude '.gitignore' \
  --exclude 'package.json' \
  --exclude 'bin' \
  --exclude 'README.md' \
  SKILL.md scripts references \
  "${DSH_HOME:-$HOME/.dsh}/skills/pwnhustcollege/"
```

## Update

After a new npm release, rerun `npm install --global @hust-open-atom-club/pwnhustcollege-skill` and then `pwnhustcollege-skill install`; after pulling or editing the skill locally, rerun the manual install or the installer command only.

## Repository Layout

- `SKILL.md`: skill metadata and workflow
- `bin/install.js`: the `pwnhustcollege-skill` installer command
- `scripts/platform_api.sh`: platform API shell helpers (source it, see header)
- `scripts/recon.sh`: remote reconnaissance script (takes the target binary path)
- `scripts/exploit_template.py`: pwntools exploit template
- `references/pwn-patterns.md`: vulnerability pattern reference
- `references/platform-api.md`: platform API details and deployment quirks

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
