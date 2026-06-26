import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { installRules, listAvailableRules } from "./install-rules.mjs";

const entrypoint = new URL("./install-rules.mjs", import.meta.url).pathname;

function makeSourceRepo(rules = { "alpha.mdc": "alpha", "beta.mdc": "beta" }) {
  const root = mkdtempSync(join(tmpdir(), "install-rules-src-"));
  const rulesDir = join(root, "rules");
  mkdirSync(rulesDir, { recursive: true });
  for (const [name, content] of Object.entries(rules)) {
    writeFileSync(join(rulesDir, name), content);
  }
  return root;
}

function makeTarget() {
  return mkdtempSync(join(tmpdir(), "install-rules-dst-"));
}

test("listAvailableRules returns sorted .mdc files only", async () => {
  const source = makeSourceRepo({ "b.mdc": "b", "a.mdc": "a", "notes.txt": "ignore" });
  try {
    const rules = await listAvailableRules(source);
    assert.deepEqual(rules, ["a.mdc", "b.mdc"]);
  } finally {
    rmSync(source, { recursive: true, force: true });
  }
});

test("installRules copies all rules into <target>/.cursor/rules", async () => {
  const source = makeSourceRepo();
  const target = makeTarget();
  try {
    const summary = await installRules({ sourceRoot: source, targets: [target] });

    assert.deepEqual(summary.selected, ["alpha.mdc", "beta.mdc"]);
    assert.equal(summary.results.length, 1);
    assert.deepEqual(summary.results[0].copied, ["alpha.mdc", "beta.mdc"]);
    assert.deepEqual(summary.results[0].skipped, []);

    const destDir = join(target, ".cursor", "rules");
    assert.equal(readFileSync(join(destDir, "alpha.mdc"), "utf8"), "alpha");
    assert.equal(readFileSync(join(destDir, "beta.mdc"), "utf8"), "beta");
  } finally {
    rmSync(source, { recursive: true, force: true });
    rmSync(target, { recursive: true, force: true });
  }
});

test("installRules installs into multiple targets at once", async () => {
  const source = makeSourceRepo();
  const targetA = makeTarget();
  const targetB = makeTarget();
  try {
    const summary = await installRules({ sourceRoot: source, targets: [targetA, targetB] });

    assert.equal(summary.results.length, 2);
    for (const root of [targetA, targetB]) {
      assert.ok(existsSync(join(root, ".cursor", "rules", "alpha.mdc")));
    }
  } finally {
    rmSync(source, { recursive: true, force: true });
    rmSync(targetA, { recursive: true, force: true });
    rmSync(targetB, { recursive: true, force: true });
  }
});

test("installRules skips existing rules unless force is set", async () => {
  const source = makeSourceRepo();
  const target = makeTarget();
  try {
    const destDir = join(target, ".cursor", "rules");
    mkdirSync(destDir, { recursive: true });
    writeFileSync(join(destDir, "alpha.mdc"), "old");

    const skipSummary = await installRules({ sourceRoot: source, targets: [target] });
    assert.deepEqual(skipSummary.results[0].skipped, ["alpha.mdc"]);
    assert.deepEqual(skipSummary.results[0].copied, ["beta.mdc"]);
    assert.equal(readFileSync(join(destDir, "alpha.mdc"), "utf8"), "old");

    const forceSummary = await installRules({ sourceRoot: source, targets: [target], force: true });
    assert.deepEqual(forceSummary.results[0].copied, ["alpha.mdc", "beta.mdc"]);
    assert.equal(readFileSync(join(destDir, "alpha.mdc"), "utf8"), "alpha");
  } finally {
    rmSync(source, { recursive: true, force: true });
    rmSync(target, { recursive: true, force: true });
  }
});

test("installRules selects specific rules by slug with or without extension", async () => {
  const source = makeSourceRepo();
  const target = makeTarget();
  try {
    const summary = await installRules({
      sourceRoot: source,
      targets: [target],
      rules: ["alpha", "beta.mdc"],
    });
    assert.deepEqual(summary.selected, ["alpha.mdc", "beta.mdc"]);
  } finally {
    rmSync(source, { recursive: true, force: true });
    rmSync(target, { recursive: true, force: true });
  }
});

test("installRules throws on unknown rule names", async () => {
  const source = makeSourceRepo();
  const target = makeTarget();
  try {
    await assert.rejects(
      () => installRules({ sourceRoot: source, targets: [target], rules: ["nope"] }),
      /Unknown rule\(s\): nope/,
    );
  } finally {
    rmSync(source, { recursive: true, force: true });
    rmSync(target, { recursive: true, force: true });
  }
});

test("dry-run reports selections without writing files", async () => {
  const source = makeSourceRepo();
  const target = makeTarget();
  try {
    const summary = await installRules({ sourceRoot: source, targets: [target], dryRun: true });
    assert.equal(summary.dryRun, true);
    assert.deepEqual(summary.results[0].copied, ["alpha.mdc", "beta.mdc"]);
    assert.ok(!existsSync(join(target, ".cursor", "rules", "alpha.mdc")));
  } finally {
    rmSync(source, { recursive: true, force: true });
    rmSync(target, { recursive: true, force: true });
  }
});

test("CLI prints help without installing", () => {
  const result = spawnSync(process.execPath, [entrypoint, "--help"], { encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /--target/);
  assert.match(result.stdout, /--dry-run/);
  assert.equal(result.stderr, "");
});

test("CLI rejects unknown arguments", () => {
  const result = spawnSync(process.execPath, [entrypoint, "--bogus"], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown argument: --bogus/);
});

test("CLI installs from --root into --target", () => {
  const source = makeSourceRepo();
  const target = makeTarget();
  try {
    const result = spawnSync(
      process.execPath,
      [entrypoint, "--root", source, "--target", target],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 0);
    assert.match(result.stdout, /installed: 2 \/ 2/);
    assert.ok(existsSync(join(target, ".cursor", "rules", "alpha.mdc")));
  } finally {
    rmSync(source, { recursive: true, force: true });
    rmSync(target, { recursive: true, force: true });
  }
});
