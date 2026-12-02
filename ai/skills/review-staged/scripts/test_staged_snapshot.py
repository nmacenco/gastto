"""Behavioral Git fixtures. All Git mutations are confined to disposable repos."""

import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import staged_snapshot as subject


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="review-staged-test-")
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name).resolve()
        self.repo = self.base / "repo"
        self.repo.mkdir()
        self.run_git("init", "-q")
        self.run_git("config", "user.name", "Synthetic Reviewer")
        self.run_git("config", "user.email", "review@example.invalid")
        self.run_git("config", "commit.gpgsign", "false")
        self.run_git("config", "core.hooksPath", "/dev/null")
        self.run_git("config", "core.autocrlf", "false")

    def run_git(self, *args, data=None):
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        env.update(GIT_CONFIG_NOSYSTEM="1", GIT_TERMINAL_PROMPT="0")
        result = subprocess.run(["git", "-C", str(self.repo), *args], input=data, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.assertEqual(result.returncode, 0, result.stderr.decode(errors="replace"))
        return result.stdout

    def write(self, name, content, stage=True):
        target = self.repo / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content if isinstance(content, bytes) else content.encode())
        if stage:
            self.run_git("add", "--", name)

    def commit(self):
        self.run_git("commit", "-qm", "Synthetic baseline", "--allow-empty")

    def export(self, manifest=None):
        return subject.materialize(self.repo, manifest or subject.capture(self.repo), self.base / "export")

    def saved_manifest(self, manifest):
        path = self.base / "manifest.json"
        path.write_text(json.dumps(manifest))
        return path

    def test_partial_staging_exports_index_bytes_and_preserves_original(self):
        self.write("source.txt", "baseline\n")
        self.commit()
        self.write("source.txt", "staged defect\n")
        self.write("source.txt", "unstaged repair\n", stage=False)
        raw_index = (self.repo / ".git/index").read_bytes()
        before_status = self.run_git("status", "--porcelain=v1", "-z")
        manifest = subject.capture(self.repo)
        self.assertEqual(subject.read_source(self.repo, manifest, "source.txt"), b"staged defect\n")
        self.assertEqual(subject.read_source(self.repo, manifest, "source.txt", "head"), b"baseline\n")
        self.assertEqual(self.export(manifest)["status"], "current")
        self.assertEqual((self.base / "export/source.txt").read_bytes(), b"staged defect\n")
        self.assertEqual((self.repo / "source.txt").read_text(), "unstaged repair\n")
        self.assertEqual((self.repo / ".git/index").read_bytes(), raw_index)
        self.assertEqual(self.run_git("status", "--porcelain=v1", "-z"), before_status)

    def test_staged_only_file_and_untracked_dependency_are_distinct(self):
        self.write("main.txt", "requires dependency")
        self.write("dependency.txt", "not staged", stage=False)
        (self.repo / "main.txt").unlink()
        manifest = subject.capture(self.repo)
        self.assertIsNone(manifest["head"])
        self.assertEqual([e["path"] for e in manifest["entries"]], ["main.txt"])
        result = self.export(manifest)
        self.assertEqual(result["exported"], ["main.txt"])
        self.assertFalse((self.base / "export/dependency.txt").exists())

    def test_empty_index_and_initial_repository(self):
        manifest = subject.capture(self.repo)
        self.assertEqual(manifest["changes"], [])
        self.assertIsNone(manifest["head"])
        path = self.base / "empty.json"
        with contextlib.redirect_stdout(io.StringIO()) as stdout:
            self.assertEqual(subject.main(["capture", "--repo", str(self.repo), "--manifest", str(path)]), 0)
        self.assertEqual(json.loads(stdout.getvalue())["status"], "no_staged_changes")

    def test_unchanged_committed_candidate_has_no_changes(self):
        self.write("file", "same")
        self.commit()
        self.assertEqual(subject.capture(self.repo)["changes"], [])

    def test_zero_entry_index_with_staged_deletions_is_not_an_empty_review(self):
        self.write("deleted", "old source")
        self.commit()
        self.run_git("rm", "deleted")
        manifest = subject.capture(self.repo)
        self.assertEqual(manifest["entries"], [])
        self.assertEqual(manifest["changes"][0]["status"], "deleted")
        self.assertEqual(subject.read_source(self.repo, manifest, "deleted", "head"), b"old source")

    def test_intent_to_add_is_not_a_staged_addition_or_exported_dependency(self):
        self.commit()
        self.write("draft", "not yet staged", stage=False)
        self.run_git("add", "-N", "draft")
        manifest = subject.capture(self.repo)
        self.assertEqual(manifest["changes"], [])
        self.assertEqual(manifest["entries"], [])
        with self.assertRaisesRegex(subject.ReviewError, "path_not_in_candidate"):
            subject.read_source(self.repo, manifest, "draft")
        # Staging an actually empty file must change identity despite the same ls-files OID.
        self.write("draft", "")
        self.assertEqual(subject.verify(self.repo, manifest)["status"], "outdated")
        self.assertEqual(subject.capture(self.repo)["changes"][0]["status"], "added")

    def test_sparse_index_does_not_invent_changes_or_omit_head_sources(self):
        self.write("a/file", "one")
        self.write("b/file", "two")
        self.commit()
        self.run_git("sparse-checkout", "init", "--cone", "--sparse-index")
        self.run_git("sparse-checkout", "set", "a")
        manifest = subject.capture(self.repo)
        self.assertEqual(manifest["changes"], [])
        self.assertEqual({e["path"] for e in manifest["entries"]}, {"a/file", "b/file"})
        self.assertEqual(subject.read_source(self.repo, manifest, "b/file"), b"two")

    def test_git_replace_cannot_change_pinned_bytes_before_or_after_capture(self):
        self.write("file", "original")
        oid = self.run_git("hash-object", "file").decode().strip()
        self.write("other", "replacement", stage=False)
        replacement = self.run_git("hash-object", "-w", "other").decode().strip()
        manifest = subject.capture(self.repo)
        self.run_git("replace", oid, replacement)
        self.assertEqual(subject.verify(self.repo, manifest)["status"], "current")
        self.assertEqual(subject.read_source(self.repo, manifest, "file"), b"original")
        self.assertEqual(subject.read_source(self.repo, subject.capture(self.repo), "file"), b"original")

    def test_deletion_rename_and_mode_change_have_before_after_identity(self):
        self.write("old", "rename")
        self.write("delete", "gone")
        self.write("executable", "script")
        self.commit()
        self.run_git("mv", "old", "new")
        self.run_git("rm", "delete")
        self.run_git("update-index", "--chmod=+x", "executable")
        manifest = subject.capture(self.repo)
        changes = {c["path"]: c for c in manifest["changes"]}
        self.assertEqual(changes["old"]["before"]["oid"], changes["new"]["after"]["oid"])
        self.assertEqual(changes["delete"]["status"], "deleted")
        self.assertEqual(changes["executable"]["after"]["mode"], "100755")
        self.assertEqual(subject.read_source(self.repo, manifest, "delete", "head"), b"gone")
        self.export(manifest)
        self.assertFalse((self.base / "export/delete").exists())
        self.assertTrue((self.base / "export/executable").stat().st_mode & 0o100)

    def test_unusual_filenames_do_not_execute_commands_or_split_records(self):
        names = ["space name", "line\nbreak", "tab\there", "-option", "$(touch HACKED)", "café.txt"]
        for i, name in enumerate(names):
            self.write(name, str(i))
        manifest = subject.capture(self.repo)
        self.assertEqual({e["path"] for e in manifest["entries"]}, set(names))
        self.export(manifest)
        for i, name in enumerate(names):
            self.assertEqual((self.base / "export" / name).read_text(), str(i))
        self.assertFalse((self.repo / "HACKED").exists())

    def test_head_or_index_change_is_outdated(self):
        self.write("file", "one")
        self.commit()
        manifest = subject.capture(self.repo)
        self.write("file", "two")
        self.assertEqual(subject.verify(self.repo, manifest)["status"], "outdated")
        with self.assertRaisesRegex(subject.ReviewError, "outdated"):
            subject.materialize(self.repo, manifest, self.base / "export")
        stable = subject.capture(self.repo)
        self.commit()
        self.assertEqual(subject.verify(self.repo, stable)["status"], "outdated")

    def test_capture_detects_index_change_during_capture(self):
        original = subject.base_entries
        def mutate(repo, head):
            self.write("race", "changed")
            return original(repo, head)
        with patch.object(subject, "base_entries", side_effect=mutate):
            with self.assertRaisesRegex(subject.ReviewError, "outdated"):
                subject.capture(self.repo)

    def test_unmerged_index_is_refused_without_export(self):
        self.write("file", "one")
        oid = self.run_git("hash-object", "file").decode().strip()
        self.run_git("update-index", "--force-remove", "file")
        self.run_git("update-index", "--index-info", data=f"100644 {oid} 1\tfile\n100644 {oid} 2\tfile\n".encode())
        with self.assertRaisesRegex(subject.ReviewError, "unmerged_index"):
            subject.capture(self.repo)
        self.assertFalse((self.base / "export").exists())

    def test_protected_and_excluded_paths_never_reach_blob_reads(self):
        names = [".env", ".env.local", "nested/.env.production", "credentials.json", "secrets.json", "server.pem", "server.key", ".aws/config", ".npmrc", ".codebase-memory/graph.db", "nested/.codebase-memory/graph.db", "nested/node_modules/dependency", "excluded/file"]
        for name in names:
            self.write(name, "synthetic private fixture")
        self.write(".env.example", "CONFIG_FIELD=")
        manifest = subject.capture(self.repo, ["excluded"])
        read_oids = []
        original = subject.git
        def spy(repo, *args, **kwargs):
            if args and args[0] == "cat-file":
                read_oids.append(args[-1])
            return original(repo, *args, **kwargs)
        with patch.object(subject, "git", side_effect=spy):
            result = self.export(manifest)
            for name in names:
                with self.assertRaises(subject.ReviewError):
                    subject.read_source(self.repo, manifest, name)
        allowed_oid = next(e["oid"] for e in manifest["entries"] if e["path"] == ".env.example")
        self.assertEqual(set(read_oids), {allowed_oid})
        self.assertEqual(result["exported"], [".env.example"])
        self.assertEqual({e["path"] for e in result["omitted"]}, set(names))

    def test_protected_head_source_is_not_read(self):
        self.write(".env", "synthetic fixture")
        self.commit()
        self.run_git("rm", ".env")
        manifest = subject.capture(self.repo)
        with self.assertRaisesRegex(subject.ReviewError, "protected_path"):
            subject.read_source(self.repo, manifest, ".env", "head")

    def test_binary_non_utf8_and_large_files_are_omitted(self):
        self.write("binary", b"a\0b")
        self.write("non-utf8", b"\xff")
        self.write("large", b"x" * (subject.MAX_BLOB_BYTES + 1))
        result = self.export()
        self.assertEqual({e["reason"] for e in result["omitted"]}, {"binary_blob", "non_utf8_blob", "oversized_blob"})
        self.assertEqual(result["exported"], [])

    def test_safe_relative_symlink_is_preserved(self):
        self.write("source/file", "source")
        (self.repo / "link").symlink_to("source")
        self.run_git("add", "link")
        result = self.export()
        self.assertEqual(set(result["exported"]), {"source/file", "link"})
        self.assertEqual((self.base / "export/link/file").read_text(), "source")

    def test_unsafe_missing_protected_and_loop_links_are_not_followed(self):
        for name, link in [("outside", "../outside"), ("absolute", "/etc/passwd"), ("private", ".env"), ("missing", "missing-target"), ("loop-a", "loop-b"), ("loop-b", "loop-a")]:
            (self.repo / name).symlink_to(link)
            self.run_git("add", name)
        result = self.export()
        self.assertEqual(result["exported"], [])
        self.assertEqual(len(result["omitted"]), 6)
        self.assertFalse((self.base / "outside").exists())

    def test_submodule_entry_is_metadata_only(self):
        self.commit()
        oid = self.run_git("rev-parse", "HEAD").decode().strip()
        self.run_git("update-index", "--add", "--cacheinfo", f"160000,{oid},vendor")
        self.assertEqual(self.export()["omitted"], [{"path": "vendor", "reason": "unsupported_entry"}])

    def test_submodule_ignore_config_cannot_hide_a_staged_gitlink_change(self):
        self.commit()
        first = self.run_git("rev-parse", "HEAD").decode().strip()
        self.run_git("update-index", "--add", "--cacheinfo", f"160000,{first},vendor")
        self.commit()
        second = self.run_git("rev-parse", "HEAD").decode().strip()
        self.run_git("update-index", "--cacheinfo", f"160000,{second},vendor")
        self.run_git("config", "diff.ignoreSubmodules", "all")
        manifest = subject.capture(self.repo)
        self.assertEqual(manifest["changes"][0]["path"], "vendor")
        self.assertEqual(manifest["changes"][0]["after"]["oid"], second)

    def test_promisor_configuration_prevents_all_blob_reads_without_git_writes(self):
        self.write("file", "source")
        self.commit()
        self.run_git("config", "remote.origin.promisor", "true")
        manifest = subject.capture(self.repo)
        objects_before = sorted(str(p.relative_to(self.repo)) for p in (self.repo / ".git/objects").rglob("*"))
        original = subject.git
        def guarded(repo, *args, **kwargs):
            self.assertNotEqual(args[0], "cat-file", 'Promisor access must stop before object lookup')
            return original(repo, *args, **kwargs)
        with patch.object(subject, "git", side_effect=guarded):
            with self.assertRaisesRegex(subject.ReviewError, "promisor_repository_not_supported"):
                subject.read_source(self.repo, manifest, "file")
            self.assertEqual(self.export(manifest)["omitted"], [{"path": "file", "reason": "promisor_repository_not_supported"}])
        objects_after = sorted(str(p.relative_to(self.repo)) for p in (self.repo / ".git/objects").rglob("*"))
        self.assertEqual(objects_before, objects_after)

    def test_output_must_be_new_and_outside_repository_and_git_directory(self):
        self.write("file", "source")
        manifest = subject.capture(self.repo)
        for destination in [self.repo / "new", self.repo / ".git/new", self.base]:
            with self.assertRaises(subject.ReviewError):
                subject.materialize(self.repo, manifest, destination)
        (self.base / "redirect").symlink_to(self.repo)
        with self.assertRaises(subject.ReviewError):
            subject.materialize(self.repo, manifest, self.base / "redirect/new")

    def test_cli_cyclic_output_parent_returns_bounded_error(self):
        self.write("file", "source")
        manifest = self.saved_manifest(subject.capture(self.repo))
        (self.base / "cycle").symlink_to("cycle")
        destination = self.base / "cycle" / "new"
        cases = (
            ["capture", "--manifest", str(destination)],
            ["materialize", "--manifest", str(manifest), "--destination", str(destination)],
        )
        for args in cases:
            with self.subTest(command=args[0]):
                result = subprocess.run(
                    [sys.executable, subject.__file__, *args, "--repo", str(self.repo)], capture_output=True,
                )
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertEqual(json.loads(result.stdout), {"status": "error", "code": "unsafe_output_parent"})
                self.assertEqual(result.stderr, b"")

    def test_cli_cyclic_manifest_parent_returns_bounded_error(self):
        (self.base / "cycle").symlink_to("cycle")
        manifest = self.base / "cycle" / "manifest.json"
        for command in ("verify", "read", "materialize"):
            with self.subTest(command=command):
                result = subprocess.run(
                    [sys.executable, subject.__file__, command, "--repo", str(self.repo),
                     "--manifest", str(manifest), "--path", "file", "--destination", str(self.base / "export")],
                    capture_output=True,
                )
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertEqual(json.loads(result.stdout), {"status": "error", "code": "protected_input"})
                self.assertEqual(result.stderr, b"")
                self.assertFalse((self.base / "export").exists())

    def test_manifest_cannot_replace_path_oid_or_exclusions_with_invalid_types(self):
        self.write("one", "one")
        self.write("two", "two")
        manifest = subject.capture(self.repo)
        manifest["entries"][0]["oid"] = manifest["entries"][1]["oid"]
        with self.assertRaisesRegex(subject.ReviewError, "invalid_manifest"):
            subject.load_manifest(self.repo, self.saved_manifest(manifest))
        manifest = subject.capture(self.repo)
        manifest["excludes"] = "bad"
        with self.assertRaisesRegex(subject.ReviewError, "invalid_manifest"):
            subject.load_manifest(self.repo, self.saved_manifest(manifest))

    def test_manifest_does_not_read_protected_or_symlink_input(self):
        path = self.base / ".env"
        with self.assertRaisesRegex(subject.ReviewError, "protected_input"):
            subject.load_manifest(self.repo, path)
        target = self.base / "link.json"
        target.symlink_to(path)
        with self.assertRaisesRegex(subject.ReviewError, "protected_input"):
            subject.load_manifest(self.repo, target)
        private_dir = self.base / ".aws"
        private_dir.mkdir()
        private_manifest = private_dir / "config"
        # An absent protected input must be rejected before attempting to open it.
        with self.assertRaisesRegex(subject.ReviewError, "protected_input"):
            subject.load_manifest(self.repo, private_manifest)
        (self.base / "redirect").symlink_to(private_dir)
        with self.assertRaisesRegex(subject.ReviewError, "protected_input"):
            subject.load_manifest(self.repo, self.base / "redirect/config")

    def test_non_object_manifest_returns_bounded_json_without_traceback(self):
        for value in ([], None, 1, "input"):
            path = self.saved_manifest(value)
            with contextlib.redirect_stdout(io.StringIO()) as stdout:
                result = subject.main(["verify", "--repo", str(self.repo), "--manifest", str(path)])
            self.assertEqual(result, 2)
            self.assertEqual(json.loads(stdout.getvalue()), {"status": "error", "code": "invalid_manifest"})

    def test_deeply_nested_manifest_is_bounded_invalid_input(self):
        path = self.base / "nested.json"
        path.write_text("[" * 20000 + "0" + "]" * 20000)
        with contextlib.redirect_stdout(io.StringIO()) as stdout:
            self.assertEqual(subject.main(["verify", "--repo", str(self.repo), "--manifest", str(path)]), 2)
        self.assertEqual(json.loads(stdout.getvalue()), {"status": "error", "code": "invalid_manifest"})

    def test_git_environment_cannot_redirect_capture(self):
        self.write("one", "one")
        with patch.dict(os.environ, {"GIT_INDEX_FILE": str(self.base / "not-the-index"), "GIT_DIR": str(self.base / "bad")}):
            self.assertEqual(subject.capture(self.repo)["entries"][0]["path"], "one")

    def test_cli_capture_read_verify_and_materialize(self):
        self.write("file", "staged source\n")
        script = str(Path(subject.__file__))
        manifest = str(self.base / "cli.json")
        def run(*args):
            return subprocess.run([sys.executable, script, *args, "--repo", str(self.repo), "--manifest", manifest], capture_output=True)
        captured = run("capture")
        self.assertEqual(captured.returncode, 0, captured.stderr)
        self.assertEqual(json.loads(captured.stdout)["status"], "captured")
        self.assertEqual(run("read", "--path", "file").stdout, b"staged source\n")
        self.assertEqual(json.loads(run("verify").stdout)["status"], "current")
        self.assertEqual(json.loads(run("materialize", "--destination", str(self.base / "cli-export")).stdout)["status"], "current")
        self.write("file", "changed")
        stale = run("verify")
        self.assertEqual(stale.returncode, 2)
        self.assertEqual(json.loads(stale.stdout)["status"], "outdated")


if __name__ == "__main__":
    unittest.main()
