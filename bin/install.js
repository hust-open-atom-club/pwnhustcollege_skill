#!/usr/bin/env node

const fs = require("fs");
const os = require("os");
const path = require("path");

const skillName = "pwnhustcollege";
const packageRoot = path.resolve(__dirname, "..");

function usage() {
  console.log(`Usage:
  pwnhustcollege-skill install [--path <skill-directory>]

Options:
  --path <dir>  Install directly to this skill directory.
  --help        Show this help message.`);
}

function defaultInstallDir() {
  const dshHome = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
  return path.join(dshHome, "skills", skillName);
}

function parseArgs(argv) {
  const args = [...argv];
  let target = defaultInstallDir();

  const command = args.shift();
  if (command === "--help" || command === "-h") {
    usage();
    process.exit(0);
  }
  if (command !== "install") {
    usage();
    throw new Error("Missing required command: install");
  }

  while (args.length) {
    const arg = args.shift();
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    }
    if (arg === "--path" || arg.startsWith("--path=")) {
      const value = arg === "--path" ? args.shift() : arg.slice("--path=".length);
      if (!value || value.startsWith("-")) {
        throw new Error("--path requires a directory");
      }
      target = path.resolve(value);
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return target;
}

function copySkillFile(relativePath, targetDir) {
  const source = path.join(packageRoot, relativePath);
  const target = path.join(targetDir, relativePath);
  fs.cpSync(source, target, { recursive: true });
}

function isSameOrInside(parent, child) {
  const rel = path.relative(parent, child);
  return (
    rel === "" ||
    (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel))
  );
}

function resolveWithRealAncestors(targetPath) {
  let current = path.resolve(targetPath);
  const trailing = [];

  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    trailing.unshift(path.basename(current));
    current = parent;
  }

  const realBase = fs.existsSync(current) ? fs.realpathSync(current) : current;
  return trailing.length ? path.join(realBase, ...trailing) : realBase;
}

function assertSafeTargetDir(targetDir) {
  const resolvedTarget = resolveWithRealAncestors(targetDir);
  const resolvedRoot = fs.realpathSync(packageRoot);

  if (resolvedTarget === path.parse(resolvedTarget).root) {
    throw new Error(`Refusing to overwrite filesystem root: ${resolvedTarget}`);
  }
  if (
    isSameOrInside(resolvedTarget, resolvedRoot) ||
    isSameOrInside(resolvedRoot, resolvedTarget)
  ) {
    throw new Error(
      `Refusing to install into a directory overlapping package root: ${resolvedTarget}`
    );
  }
}

function isPackageEntry(source, target) {
  const installed = fs.lstatSync(target);
  const packaged = fs.lstatSync(source, { throwIfNoEntry: false });
  if (installed.isFile()) return packaged?.isFile();
  if (!installed.isDirectory() || !packaged?.isDirectory()) return false;
  return fs.readdirSync(target).every(name =>
    isPackageEntry(path.join(source, name), path.join(target, name))
  );
}

function assertReplaceable(targetDir, required) {
  const target = fs.lstatSync(targetDir, { throwIfNoEntry: false });
  if (!target) return;
  if (!target.isDirectory()) {
    throw new Error(`Expected a skill directory: ${targetDir}`);
  }

  const entries = fs.readdirSync(targetDir);
  if (!entries.length) return;

  const manifest = path.join(targetDir, "SKILL.md");
  if (
    !entries.includes("SKILL.md") ||
    !entries.every(entry => required.includes(entry) &&
      isPackageEntry(path.join(packageRoot, entry), path.join(targetDir, entry))) ||
    !fs.readFileSync(manifest, "utf8").replace(/\r\n/g, "\n").startsWith(`---\nname: ${skillName}\n`)
  ) {
    throw new Error(`Refusing to replace an unrecognized installation: ${targetDir}. Choose an empty directory with --path.`);
  }
}

function install(targetDir) {
  assertSafeTargetDir(targetDir);

  const required = ["SKILL.md", "scripts", "references"];
  for (const entry of required) {
    if (!fs.existsSync(path.join(packageRoot, entry))) {
      throw new Error(`Package is missing required entry: ${entry}`);
    }
  }

  assertReplaceable(targetDir, required);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  for (const entry of required) {
    copySkillFile(entry, targetDir);
  }

  console.log(`Installed ${skillName} skill to ${targetDir}`);
  console.log("Restart DeepSeek Harness to reload skill metadata.");
}

try {
  install(parseArgs(process.argv.slice(2)));
} catch (error) {
  console.error(`Install failed: ${error.message}`);
  process.exit(1);
}
