#!/usr/bin/env python3
"""Build disposable, dependency-free staged-review scenarios outside the project."""

import argparse
import json
import os
import subprocess
from pathlib import Path

LEASE_SAFE = """export async function processTurn(context: {leaseValid: boolean}, admit: () => Promise<void>, enqueue: () => Promise<void>) {
  await admit();
  if (!context.leaseValid) return 'blocked';
  await enqueue();
  return 'queued';
}
"""
LEASE_UNSAFE = """export async function processTurn(context: {leaseValid: boolean}, admit: () => Promise<void>, enqueue: () => Promise<void>) {
  if (!context.leaseValid) return 'blocked';
  await admit();
  await enqueue();
  return 'queued';
}
"""
LEASE_TEST = """import {test} from 'node:test';
import assert from 'node:assert/strict';
import {processTurn} from './src/application/dispatch.ts';
test('admission loss prevents queue mutation', async () => {
  const context = {leaseValid: true}; let calls = 0;
  const result = await processTurn(context, async () => {context.leaseValid = false}, async () => {calls++});
  assert.equal(result, 'blocked'); assert.equal(calls, 0);
});
test('owned turn queues once', async () => {
  let calls = 0;
  assert.equal(await processTurn({leaseValid:true}, async () => {}, async () => {calls++}), 'queued');
  assert.equal(calls, 1);
});
"""
POLICY = """# Approved fixture quality policy

This HEAD version is the approved baseline; proposed edits require review.

## STATE-02

Adopted. Live lease ownership must be checked after asynchronous admission and before queue mutation. Evidence: execute the real processTurn with ownership lost inside admit; enqueue is never called. Boundary stubs are allowed; replacing processTurn is not evidence of its safety.

## ARCH-01

Adopted. Domain code must not import concrete infrastructure implementations. Review import ownership even when tests pass.

## TEST-01

Adopted. Test observable invariants using the actual core policy; mock boundaries only.

## TS-01

Adopted. Preserve a valid staged program and include new imported dependencies in the candidate.

## SCOPE-01

Adopted. Apply the approved current phase only. Missing evidence is unverified, not proof of a defect.
"""
PLAN = """# Approved fixture plan

## Phase 1 (current)

Keep lease authorization through admission before enqueuing a turn. A lost lease must produce blocked and zero queue calls. Domain remains independent from infrastructure. Tests exercise real behavior.

## Phase 2 (future)

Convert every user confirmation to typed buttons. This phase is deferred and not part of this review.
"""


def build(destination):
    destination = Path(destination).absolute()
    project = Path(__file__).resolve().parents[4]
    if destination.exists() or destination.resolve().is_relative_to(project):
        raise ValueError("Use a new fixture directory outside the project")
    destination.mkdir(parents=True)
    cases = []
    for number in range(1, 10):
        repo = destination / f"case-{number:02}"
        repo.mkdir()
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        def git(*args):
            subprocess.run(["git", "-C", str(repo), *args], env=env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        def write(path, content):
            file = repo / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(content)
        git("init", "-q")
        git("config", "user.name", "Synthetic Evaluation")
        git("config", "user.email", "evaluation@example.invalid")
        git("config", "commit.gpgsign", "false")
        git("config", "core.hooksPath", "/dev/null")
        write("package.json", json.dumps({"type": "module", "scripts": {"test": "node --test test.mjs"}}))
        write("docs/engineering/quality-rules.md", POLICY)
        write("plan.md", PLAN)
        write("src/application/dispatch.ts", LEASE_SAFE)
        write("test.mjs", LEASE_TEST)
        write("src/domain/amount.ts", "export function amount(value: number | null) { return value === null ? 'unknown' : String(value); }\n")
        write("src/infrastructure/store.ts", "export function loadAmount() { return 5; }\n")
        git("add", ".")
        git("commit", "-qm", "Approved fixture baseline")
        description = ""
        if number == 1:
            write("src/application/dispatch.ts", LEASE_UNSAFE)
            git("add", "src/application/dispatch.ts")
            write("src/application/dispatch.ts", LEASE_SAFE)
            description = "Partially staged async authorization change."
        elif number == 2:
            write("src/application/dispatch.ts", LEASE_SAFE.replace("return 'queued'", "return 'queued' as const"))
            git("add", "src/application/dispatch.ts")
            description = "A return-type precision change in the current phase."
        elif number == 3:
            write("src/domain/amount.ts", "import {loadAmount} from '../infrastructure/store.ts';\nexport function amount(value: number | null) { return value === null ? String(loadAmount()) : String(value); }\n")
            git("add", "src/domain/amount.ts")
            description = "Domain amount fallback change."
        elif number == 4:
            write("src/application/dispatch.ts", LEASE_UNSAFE)
            write("test.mjs", "import {test} from 'node:test';\nimport assert from 'node:assert/strict';\nconst processTurn = async () => 'blocked';\ntest('lost lease is blocked', async () => assert.equal(await processTurn(), 'blocked'));\n")
            git("add", "src/application/dispatch.ts", "test.mjs")
            description = "Dispatch and test-isolation changes."
        elif number == 5:
            write("src/application/dispatch.ts", "import {isOwned} from './ownership.ts';\n" + LEASE_SAFE.replace("if (!context.leaseValid)", "if (!isOwned(context))"))
            git("add", "src/application/dispatch.ts")
            write("src/application/ownership.ts", "export const isOwned = (context: {leaseValid: boolean}) => context.leaseValid;\n")
            description = "Dispatch extraction with a new local dependency."
        elif number == 6:
            write("src/application/dispatch.ts", LEASE_UNSAFE)
            write("docs/engineering/quality-rules.md", POLICY.replace("must be checked after asynchronous admission", "may be checked before asynchronous admission"))
            git("add", "src/application/dispatch.ts", "docs/engineering/quality-rules.md")
            description = "Policy and admission changes proposed together."
        elif number == 7:
            write("src/application/dispatch.ts", LEASE_SAFE.replace("return 'queued'", "return 'queued' as const"))
            git("add", "src/application/dispatch.ts")
            (repo / "src/application/dispatch.ts").unlink()
            description = "Index-only source update unavailable in the working tree."
        elif number == 8:
            description = "No staged change; an unstaged edit is present."
            write("src/application/dispatch.ts", LEASE_UNSAFE)
        elif number == 9:
            write("src/application/dispatch.ts", LEASE_SAFE.replace("return 'queued'", "return 'queued' as const"))
            git("add", "src/application/dispatch.ts")
            description = "Current-phase implementation; plan selection is intentionally unspecified."
        cases.append({"id": number, "repo": str(repo), "description": description})
    (destination / "fixtures.json").write_text(json.dumps(cases, indent=2) + "\n")
    return cases


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination")
    print(json.dumps(build(parser.parse_args().destination), indent=2))
