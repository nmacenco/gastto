# Review evidence and report contract

The [quality policy](../../../../docs/engineering/quality-rules.md) owns requirements. This reference defines output and provenance, not another rule catalog.

## Pin the reviewed artifacts

Record candidate `head` (null for an initial repository), `indexFingerprint`, capture timestamp and changed scope from the helper manifest. Identify the policy and plan/phase with origin (`head`, `index`, `working_tree` or `user`), path/reference, immutable blob ID or content hash, and approval basis. Keep the approved baseline distinct from proposed staged edits. A local approved policy is usable before its first commit, but identify it and verify its content identity again before reporting.

Reference material implementation as `index:path:line` and deletions/baselines as `head:path:line`, with the blob ID available in the evidence record. The current working-tree line number may differ. Renames have explicit old/new paths and IDs, represented as deletion/addition without content-similarity reads. Outside dependencies use the captured index, not the current filesystem. Existing untracked/unstaged files can identify an incomplete candidate but are not part of it.

If the approved plan or relevant acceptance cannot be resolved, mark that portion `not_verified`. A user-declared quality-only review with no applicable plan can use `not_applicable`; not every small change needs a plan. Do not guess from filename recency, branch name or checked tasks. Apply only the selected phase, its prerequisites and explicit accepted scope changes. A future target in a master plan is not a current implementation obligation.

## Report fields

| Field | Content |
| --- | --- |
| Status | One status from the precedence below, with its reason. |
| Candidate | Captured HEAD/fingerprint, scope, exclusions and baseline attribution. |
| Sources | Pinned policy and selected plan/phase with approval basis. |
| Compliance | Requirement/rule ID, staged location, evidence and `satisfied`, `violated`, `not_applicable` or `not_verified`. Summarize related entries; avoid a checklist of irrelevant rules. |
| Proven findings | Severity, rule or phase requirement, versioned path/line, trigger/preconditions, observed or source-proven evidence, consequence and minimum adjustment. |
| Context | Whether each defect is introduced, regressed, newly exposed or inherited; disclose scenario assumptions. |
| Suggestions and unresolved risks | Separately labeled, with evidence needed to resolve uncertainty. Missing evidence is not proof of a defect. |
| Checks | Exact command, source/workspace, dependency/toolchain basis, actual result and limitations. Separate fresh staged checks, working-tree checks and historical logs. |
| Missing coverage | Material excluded paths, skipped checks, absent infrastructure, ambiguous contracts and pending chat/live/promotion evidence. |

Findings may be static/source-proven when the control flow establishes the scenario; say whether reproduction actually ran. Severity is proportional to impact and likelihood: P0 critical, P1 high, P2 medium, P3 low. An advisory preference without a demonstrated defect stays a suggestion. Do not assert completeness or financial safety from a green formatter, lint, test count or graph result.

## Status precedence

1. `outdated`: captured HEAD/index, or an approved local plan/policy used by the report, changed during review. Findings apply only to the old capture.
2. `no_staged_changes`: unchanged HEAD/index with no changes relative to HEAD. Do not review the working tree as a replacement.
3. `needs_changes`: at least one supported blocking defect/requirement violation. Disclose verification gaps alongside findings.
4. `incomplete`: no proven blocker, but material scope, applicable requirements or required verification remain unresolved. Unmerged index, protected changed content or unavailable staged environment may make a review incomplete.
5. `no_blocking_findings`: no supported blocker found and relevant review/checks were completed within the stated scope. This is not human approval to commit/deploy and not proof of exhaustive correctness.

## Helper constraints

- Commands are `capture`, `read`, `materialize` and `verify`, always with explicit `--repo` and `--manifest`. `capture` requires a new manifest path outside the repository; `materialize` requires a new `--destination` outside both the source root and common Git directory. Existing outputs and symlinked output parents are refused.
- Capture records metadata for the full staged candidate/base and paths classified as excluded without reading their content. Intent-to-add placeholders are not staged additions; sparse directories are expanded from HEAD metadata plus the staged raw diff. Replacements, external diff/textconv and configured submodule-ignore shortcuts cannot change the captured bytes/scope. Apply additional `--exclude` prefixes at capture when instructed or when private paths are known.
- Excluded: `.env`/`.env.*` except exact `.env.example`, secret/key/credential paths recognized by the helper, Git/SSH/AWS configuration, `.npmrc` and related authentication files, generated indexer/dependency artifacts and user exclusions. This is a conservative path gate, not a guarantee of detecting every secret embedded in an ordinary source file.
- `read` emits only regular UTF-8 blobs without NUL and at most 2 MiB. Binary, oversized, non-UTF-8, sparse directory/submodule and symlink-only content are explicitly limited. A safe internal tracked symlink may be recreated in an export; external, protected, missing and cyclic targets are omitted. No submodule is fetched or dereferenced.
- The manifest is checked against Git metadata before CLI reads/materialization; protected/symlinked input paths are refused before opening it. Capture refuses unmerged stages; changes during capture/readiness verification produce `outdated`. Blob access in repositories configured for promisor/partial-clone storage is conservatively unsupported, even for locally present blobs, to prevent lazy remote fetches and Git-object writes. Missing local objects are not fetched. Metadata does not attest unstaged files or installed dependency correctness. Exports never contain the source `.git` directory or private environment files.
- Errors return exit 2 with bounded JSON and no raw Git stderr/content. Caller artifacts live in an owned temporary directory and are not written into the source repository. Export exclusions are evidence gaps, not automatically defects or complete verification.

## Example compact report

```text
Status: needs_changes.
Candidate: HEAD <oid>; index <fingerprint>; selected phase <name>.
Sources: policy <origin/path/hash/approval>; plan <origin/path/hash/approval>.

P1 STATE-02, index:src/worker.ts:42 (introduced).
Trigger: lease renewal fails during admission, then the code opens a new execution context.
Evidence: source path plus controlled race test; the queue boundary was invoked once after loss.
Impact: this job mutates work without current ownership.
Minimum adjustment: retain lease invalidation across the handoff and test the negative effect.

Compliance: <requirement -> candidate location -> evidence -> state>.
Suggestions: <optional, separate from defects>.
Checks: <command -> exact source/workspace -> actual result>.
Missing evidence: <relevant unresolved checks, not a pass>.
```
