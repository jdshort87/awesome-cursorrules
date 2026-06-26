#!/usr/bin/env node

import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir } from "node:fs/promises";
import { basename, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RULE_EXTENSION = ".mdc";
const CURSOR_RULES_SUBPATH = join(".cursor", "rules");

const repoRootFromScript = fileURLToPath(new URL("..", import.meta.url));

const helpText = `Usage: node scripts/install-rules.mjs [options]

Copy this repository's Cursor rules into the .cursor/rules/ directory of one or
more target projects. This is the bulk equivalent of manually copying a single
.mdc file, letting you install the contents of this repo across Cursor projects.

Options:
  --target <dir>   Project directory to install rules into. Repeat to install
                   into several projects at once. Defaults to the current
                   working directory.
  --rule <slug>    Install only the named rule (with or without the ${RULE_EXTENSION}
                   extension). Repeat to select several rules. Defaults to all
                   rules under rules/.
  --force          Overwrite rules that already exist in the target project.
  --dry-run        Print what would be installed without writing any files.
  --root <dir>     Source repository root containing rules/. Defaults to this
                   repository.
  --help           Show this help text.

Examples:
  node scripts/install-rules.mjs --target ../my-app
  node scripts/install-rules.mjs --target ../app-a --target ../app-b --force
  node scripts/install-rules.mjs --rule typescript --rule clean-code --target ../my-app
`;

export async function listAvailableRules(sourceRoot = repoRootFromScript) {
  const rulesDir = resolve(sourceRoot, "rules");
  if (!existsSync(rulesDir)) {
    throw new Error(`No rules directory found at ${rulesDir}`);
  }

  const entries = await readdir(rulesDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(RULE_EXTENSION))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

function normalizeRuleName(rule) {
  const name = basename(rule);
  return name.endsWith(RULE_EXTENSION) ? name : `${name}${RULE_EXTENSION}`;
}

function selectRules(available, requested) {
  if (!requested || requested.length === 0) {
    return available;
  }

  const availableSet = new Set(available);
  const selected = [];
  const missing = [];

  for (const rule of requested) {
    const name = normalizeRuleName(rule);
    if (availableSet.has(name)) {
      selected.push(name);
    } else {
      missing.push(rule);
    }
  }

  if (missing.length > 0) {
    throw new Error(`Unknown rule(s): ${missing.join(", ")}`);
  }

  return selected;
}

export async function installRules({
  sourceRoot = repoRootFromScript,
  targets = [process.cwd()],
  rules,
  force = false,
  dryRun = false,
} = {}) {
  if (!targets || targets.length === 0) {
    throw new Error("At least one --target directory is required.");
  }

  const rulesDir = resolve(sourceRoot, "rules");
  const available = await listAvailableRules(sourceRoot);
  const selected = selectRules(available, rules);

  const results = [];

  for (const target of targets) {
    const targetRoot = resolve(target);
    const destDir = join(targetRoot, CURSOR_RULES_SUBPATH);
    const copied = [];
    const skipped = [];

    if (!dryRun) {
      await mkdir(destDir, { recursive: true });
    }

    for (const ruleName of selected) {
      const source = join(rulesDir, ruleName);
      const dest = join(destDir, ruleName);

      if (existsSync(dest) && !force) {
        skipped.push(ruleName);
        continue;
      }

      if (!dryRun) {
        await copyFile(source, dest);
      }
      copied.push(ruleName);
    }

    results.push({ target: targetRoot, destDir, copied, skipped });
  }

  return { selected, dryRun, results };
}

function parseArgs(argv) {
  const parsed = { targets: [], rules: [], force: false, dryRun: false, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case "--target":
        parsed.targets.push(argv[++i]);
        break;
      case "--rule":
        parsed.rules.push(argv[++i]);
        break;
      case "--root":
        parsed.root = argv[++i];
        break;
      case "--force":
        parsed.force = true;
        break;
      case "--dry-run":
        parsed.dryRun = true;
        break;
      case "--help":
      case "-h":
        parsed.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  for (const value of [...parsed.targets, ...parsed.rules]) {
    if (value === undefined) {
      throw new Error("Missing value for --target/--rule option.");
    }
  }

  return parsed;
}

function summarize({ selected, dryRun, results }) {
  const prefix = dryRun ? "[dry-run] " : "";
  const lines = [];

  for (const { target, destDir, copied, skipped } of results) {
    lines.push(`${prefix}${target}`);
    lines.push(`  -> ${destDir}`);
    lines.push(`  installed: ${copied.length} / ${selected.length}`);
    if (skipped.length > 0) {
      lines.push(`  skipped (already present, use --force): ${skipped.length}`);
    }
  }

  return lines.join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const args = parseArgs(process.argv.slice(2));

    if (args.help) {
      console.log(helpText);
      process.exit(0);
    }

    const sourceRoot = args.root
      ? isAbsolute(args.root)
        ? args.root
        : resolve(process.cwd(), args.root)
      : repoRootFromScript;

    const summary = await installRules({
      sourceRoot,
      targets: args.targets.length > 0 ? args.targets : [process.cwd()],
      rules: args.rules,
      force: args.force,
      dryRun: args.dryRun,
    });

    console.log(summarize(summary));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
