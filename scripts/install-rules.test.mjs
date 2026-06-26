import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { installRules } from "./install-rules.mjs";

function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), "install-rules-"));
  const rulesDir = join(root, "rules");
  const projectDir = join(root, "project");

  mkdirSync(rulesDir, { recursive: true });
  mkdirSync(projectDir, { recursive: true });
  writeFileSync(join(rulesDir, "example.mdc"), "---\ndescription: Example\nglobs: **/*\nalwaysApply: false\n---\nRule body\n");
  writeFileSync(join(rulesDir, "notes.txt"), "ignored");

  return { root, rulesDir, projectDir };
}

test("installs rule files into .cursor/rules/awesome-cursorrules", () => {
  const { root, rulesDir, projectDir } = makeFixture();
  try {
    const installations = installRules({
      projects: [projectDir],
      rulesDir,
    });

    assert.equal(installations.length, 1);
    assert.equal(installations[0].ruleCount, 1);

    const installedRule = join(projectDir, ".cursor", "rules", "awesome-cursorrules", "example.mdc");
    assert.ok(existsSync(installedRule));
    assert.equal(readFileSync(installedRule, "utf8"), readFileSync(join(rulesDir, "example.mdc"), "utf8"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("dry run does not write files", () => {
  const { root, rulesDir, projectDir } = makeFixture();
  try {
    const installations = installRules({
      projects: [projectDir],
      rulesDir,
      dryRun: true,
    });

    assert.equal(installations[0].ruleCount, 1);
    assert.equal(
      existsSync(join(projectDir, ".cursor", "rules", "awesome-cursorrules", "example.mdc")),
      false,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("requires at least one project path", () => {
  assert.throws(() => installRules({ projects: [] }), /at least one --project path/i);
});
