#!/usr/bin/env node

import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_RULES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../rules");
const DEFAULT_DEST_SUBDIR = "awesome-cursorrules";

export function parseArgs(argv) {
  const parsed = {
    projects: [],
    rulesDir: DEFAULT_RULES_DIR,
    destSubdir: DEFAULT_DEST_SUBDIR,
    dryRun: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--project") {
      parsed.projects.push(argv[++i]);
    } else if (arg === "--rules-dir") {
      parsed.rulesDir = argv[++i];
    } else if (arg === "--dest-subdir") {
      parsed.destSubdir = argv[++i];
    } else if (arg === "--dry-run") {
      parsed.dryRun = true;
    } else if (arg === "--help" || arg === "-h") {
      parsed.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return parsed;
}

export function printHelp() {
  console.log(`Usage: node scripts/install-rules.mjs --project <path> [--project <path> ...]

Install awesome-cursorrules .mdc files into one or more projects.

Options:
  --project <path>     Project directory to install rules into (repeatable)
  --rules-dir <path>   Source rules directory (default: ./rules)
  --dest-subdir <name> Subdirectory under .cursor/rules/ (default: awesome-cursorrules)
  --dry-run            Show what would be installed without writing files
  -h, --help           Show this help message

Example:
  node scripts/install-rules.mjs \\
    --project ../awesome-cursor-skills \\
    --project ../my-cursor-framework \\
    --project ../vibe-tools
`);
}

function assertLocalProjectPath(projectPath) {
  const resolved = resolve(projectPath);
  if (!existsSync(resolved)) {
    throw new Error(`Project path does not exist: ${projectPath}`);
  }

  return resolved;
}

function listRuleFiles(rulesDir) {
  const resolved = resolve(rulesDir);
  if (!existsSync(resolved)) {
    throw new Error(`Rules directory does not exist: ${rulesDir}`);
  }

  return readdirSync(resolved)
    .filter((name) => name.endsWith(".mdc"))
    .sort();
}

export function installRules({
  projects,
  rulesDir = DEFAULT_RULES_DIR,
  destSubdir = DEFAULT_DEST_SUBDIR,
  dryRun = false,
} = {}) {
  if (!projects?.length) {
    throw new Error("Provide at least one --project path.");
  }

  const ruleFiles = listRuleFiles(rulesDir);
  if (ruleFiles.length === 0) {
    throw new Error(`No .mdc files found in ${rulesDir}`);
  }

  const installations = [];

  for (const project of projects) {
    const projectRoot = assertLocalProjectPath(project);
    const destDir = join(projectRoot, ".cursor", "rules", destSubdir);

    if (!dryRun) {
      mkdirSync(destDir, { recursive: true });
      for (const ruleFile of ruleFiles) {
        copyFileSync(join(rulesDir, ruleFile), join(destDir, ruleFile));
      }
    }

    installations.push({
      project: projectRoot,
      destDir,
      ruleCount: ruleFiles.length,
    });
  }

  return installations;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
      printHelp();
      process.exit(0);
    }

    const installations = installRules(args);
    for (const installation of installations) {
      const label = isAbsolute(installation.project)
        ? installation.project
        : relative(process.cwd(), installation.project) || installation.project;
      const action = args.dryRun ? "Would install" : "Installed";
      console.log(
        `${action} ${installation.ruleCount} rules into ${join(label, ".cursor", "rules", args.destSubdir)}`,
      );
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
