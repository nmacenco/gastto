#!/usr/bin/env python3
"""Read immutable Git candidate content without changing the source repository.

Only capture/materialize write files, exclusively at caller-owned new paths outside
the repository. No third-party dependencies, Git writes, external diff or filters.
"""

import argparse
import hashlib
import json
import os
import posixpath
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

VERSION = 1
MAX_BLOB_BYTES = 2 * 1024 * 1024
OID = re.compile(r"[0-9a-f]{40}(?:[0-9a-f]{24})?\Z")


class ReviewError(Exception):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


def resolve_path(path, error_code):
    try:
        return path.resolve()
    except RuntimeError:
        # pathlib reports symlink loops as RuntimeError on Python <= 3.12.
        raise ReviewError(error_code) from None


def git(repo, *args, optional=False):
    # Do not let inherited Git selectors redirect reads to another index/repository.
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0", GIT_NO_LAZY_FETCH="1", LC_ALL="C")
    result = subprocess.run(
        ["git", "--no-optional-locks", "--no-replace-objects", "-c", "core.fsmonitor=false", "-C", str(repo), *args],
        env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False,
    )
    if result.returncode and not optional:
        raise ReviewError("git_failed")
    return result


def root_for(repo):
    result = git(repo, "rev-parse", "--show-toplevel")
    return Path(os.fsdecode(result.stdout).rstrip("\n")).resolve()


def identity(repo):
    head_result = git(repo, "rev-parse", "--verify", "--quiet", "HEAD", optional=True)
    if head_result.returncode not in (0, 1):
        raise ReviewError("head_unavailable")
    raw = git(repo, "ls-files", "--stage", "--sparse", "-z").stdout
    for record in raw.split(b"\0"):
        if not record:
            continue
        fields, path = record.split(b"\t", 1)
        _mode, _oid, stage = fields.decode("ascii").split()
        if stage != "0":
            raise ReviewError("unmerged_index")
    head = head_result.stdout.decode("ascii").strip() or None
    entries = {e["path"]: e for e in base_entries(repo, head)}
    # Apply Git's metadata-only staged diff to HEAD. ls-files alone includes
    # intent-to-add placeholders and collapsed sparse-directory entries.
    diff = git(repo, "diff", "--cached", "--raw", "--no-abbrev", "--no-renames",
               "--no-ext-diff", "--no-textconv", "--ignore-submodules=none", "--ita-invisible-in-index", "-z").stdout
    records = diff.split(b"\0")
    for offset in range(0, len(records) - 1, 2):
        _old_mode, mode, _old_oid, oid, _status = records[offset].decode("ascii").split()
        path = os.fsdecode(records[offset + 1])
        if mode == "000000":
            entries.pop(path, None)
        else:
            entries[path] = {"path": path, "mode": mode, "oid": oid}
    return {
        "head": head,
        "indexFingerprint": hashlib.sha256(raw + b"\0STAGED_DIFF\0" + diff).hexdigest(),
        "entries": sorted(entries.values(), key=lambda e: e["path"]),
    }


def base_entries(repo, head):
    if not head:
        return []
    entries = []
    for record in git(repo, "ls-tree", "-r", "--full-tree", "-z", head).stdout.split(b"\0"):
        if not record:
            continue
        fields, path = record.split(b"\t", 1)
        mode, _kind, oid = fields.decode("ascii").split()
        entries.append({"path": os.fsdecode(path), "mode": mode, "oid": oid})
    return entries


def path_reason(path, excludes=()):
    parts = PurePosixPath(path).parts
    if not parts or path.startswith("/") or re.match(r"^[A-Za-z]:", path) or "\\" in path or any(p in ("", ".", "..") for p in path.split("/")):
        return "unsafe_path"
    lowered = [p.lower() for p in parts]
    if any(p in (".git", ".ssh", ".aws") for p in lowered):
        return "protected_path"
    name = lowered[-1]
    if any((p == ".env" or p.startswith(".env.")) and parts[i] != ".env.example" for i, p in enumerate(lowered)):
        return "protected_path"
    if name in ("credentials.json", ".npmrc", ".pypirc", ".netrc", ".git-credentials", "id_rsa", "id_ed25519") or name.startswith("secrets.") or name.endswith((".pem", ".key")):
        return "protected_path"
    if any(p in (".codebase-memory", "node_modules") for p in lowered):
        return "generated_artifact"
    if any(path == p or path.startswith(p.rstrip("/") + "/") for p in excludes):
        return "user_excluded"
    return None


def changes_between(before, after):
    old = {e["path"]: e for e in before}
    new = {e["path"]: e for e in after}
    changes = []
    for path in sorted(old.keys() | new.keys()):
        if old.get(path) == new.get(path):
            continue
        changes.append({
            "path": path,
            "status": "added" if path not in old else "deleted" if path not in new else "modified",
            "before": old.get(path), "after": new.get(path),
        })
    # No content similarity reads: exact renames remain attributable as deletion/addition.
    return changes


def capture(repo, excludes=()):
    repo = root_for(repo)
    before = identity(repo)
    base = base_entries(repo, before["head"])
    after = identity(repo)
    if before != after:
        raise ReviewError("outdated")
    return {
        "version": VERSION, "repoRoot": str(repo),
        "capturedAt": datetime.now(timezone.utc).isoformat(),
        **before, "baseEntries": base,
        "changes": changes_between(base, before["entries"]),
        "excludes": list(excludes),
        "exclusions": [
            {"path": p, "reason": path_reason(p, excludes)}
            for p in sorted({e["path"] for e in base + before["entries"]})
            if path_reason(p, excludes)
        ],
        "limitations": ["Renames use before/after paths, not content similarity.",
                         "Metadata-only capture has not inspected blob contents.",
                         "A source export is not a security sandbox or dependency verification."],
    }


def load_manifest(repo, path):
    path = Path(path).absolute()
    if path.is_symlink() or resolve_path(path.parent, "protected_input") != path.parent or path_reason(path.as_posix().lstrip("/")):
        raise ReviewError("protected_input")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, RecursionError):
        raise ReviewError("invalid_manifest") from None
    if not isinstance(data, dict) or data.get("version") != VERSION or data.get("repoRoot") != str(root_for(repo)):
        raise ReviewError("invalid_manifest")
    if not isinstance(data.get("excludes"), list) or not all(isinstance(p, str) for p in data["excludes"]):
        raise ReviewError("invalid_manifest")
    for field in ("entries", "baseEntries"):
        entries = data.get(field)
        if not isinstance(entries, list):
            raise ReviewError("invalid_manifest")
        seen = set()
        for entry in entries:
            if not isinstance(entry, dict) or not isinstance(entry.get("path"), str) or not OID.fullmatch(entry.get("oid", "")) or entry.get("mode") not in ("100644", "100755", "120000", "160000", "040000"):
                raise ReviewError("invalid_manifest")
            if entry["path"] in seen:
                raise ReviewError("invalid_manifest")
            seen.add(entry["path"])
    # Pin metadata to Git objects, not arbitrary manifest-supplied path/OID pairs.
    current = identity(repo)
    if current["head"] != data.get("head") or current["indexFingerprint"] != data.get("indexFingerprint"):
        raise ReviewError("outdated")
    if current["entries"] != data["entries"] or base_entries(repo, current["head"]) != data["baseEntries"]:
        raise ReviewError("invalid_manifest")
    return data


def verify(repo, manifest):
    current = identity(root_for(repo))
    same = current["head"] == manifest["head"] and current["indexFingerprint"] == manifest["indexFingerprint"]
    return {"status": "current" if same else "outdated", "head": current["head"], "indexFingerprint": current["indexFingerprint"]}


def blob(repo, entry, excludes=()):
    reason = path_reason(entry["path"], excludes)
    if reason:
        raise ReviewError(reason)
    if entry["mode"] not in ("100644", "100755", "120000"):
        raise ReviewError("unsupported_entry")
    if not OID.fullmatch(entry["oid"]):
        raise ReviewError("invalid_manifest")
    # Older Git (including 2.43) lacks a reliable no-lazy-fetch switch. Refuse
    # promisor repositories before object access rather than fetching/writing .git.
    partial = git(repo, "config", "--get-regexp", r"^(extensions\.partialclone|remote\..*\.promisor)$", optional=True)
    if partial.returncode not in (0, 1):
        raise ReviewError("object_access_unverified")
    if partial.returncode == 0:
        raise ReviewError("promisor_repository_not_supported")
    size = int(git(repo, "cat-file", "-s", entry["oid"]).stdout)
    if size > MAX_BLOB_BYTES:
        raise ReviewError("oversized_blob")
    content = git(repo, "cat-file", "blob", entry["oid"]).stdout
    if b"\0" in content:
        raise ReviewError("binary_blob")
    try:
        content.decode("utf-8")
    except UnicodeDecodeError:
        raise ReviewError("non_utf8_blob") from None
    return content


def read_source(repo, manifest, path, origin="index"):
    reason = path_reason(path, manifest["excludes"])
    if reason:
        raise ReviewError(reason)
    entries = manifest["entries"] if origin == "index" else manifest["baseEntries"]
    entry = next((e for e in entries if e["path"] == path), None)
    if not entry:
        raise ReviewError("path_not_in_candidate")
    if entry["mode"] == "120000":
        raise ReviewError("symlink_metadata_only")
    return blob(repo, entry, manifest["excludes"])


def outside_path(repo, path):
    path = Path(path).absolute()
    resolved = resolve_path(path, "unsafe_output_parent")
    common = Path(os.fsdecode(git(repo, "rev-parse", "--git-common-dir").stdout).rstrip("\n"))
    if not common.is_absolute():
        common = Path(repo) / common
    if resolved.is_relative_to(Path(repo)) or resolved.is_relative_to(resolve_path(common, "unsafe_output_parent")):
        raise ReviewError("output_inside_repository")
    if path.exists() or path.is_symlink():
        raise ReviewError("output_exists")
    if not path.parent.is_dir() or resolve_path(path.parent, "unsafe_output_parent") != path.parent:
        raise ReviewError("unsafe_output_parent")
    return path


def materialize(repo, manifest, destination):
    repo = root_for(repo)
    if verify(repo, manifest)["status"] != "current":
        raise ReviewError("outdated")
    destination = outside_path(repo, destination)
    destination.mkdir(mode=0o700)
    exported, omitted, links = [], [], []
    for entry in manifest["entries"]:
        try:
            content = blob(repo, entry, manifest["excludes"])
        except ReviewError as error:
            omitted.append({"path": entry["path"], "reason": error.code})
            continue
        target = destination / entry["path"]
        if entry["mode"] == "120000":
            links.append((entry, content.decode("utf-8")))
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as output:
            output.write(content)
        target.chmod(0o700 if entry["mode"] == "100755" else 0o600)
        exported.append(entry["path"])
    for entry, link in links:
        normalized = posixpath.normpath(posixpath.join(posixpath.dirname(entry["path"]), link))
        if not link or link.startswith("/") or "\\" in link or path_reason(normalized, manifest["excludes"]):
            omitted.append({"path": entry["path"], "reason": "unsafe_symlink"})
            continue
        target = destination / entry["path"]
        target.parent.mkdir(parents=True, exist_ok=True)
        target.symlink_to(link)
    # Check transitive targets only after every link exists; no file is written through a link.
    for entry, _link in links:
        target = destination / entry["path"]
        if not target.is_symlink():
            continue
        try:
            resolved = target.resolve(strict=True)
            safe = resolved.is_relative_to(destination) and not path_reason(resolved.relative_to(destination).as_posix(), manifest["excludes"])
        except (OSError, RuntimeError):
            safe = False
        if safe:
            exported.append(entry["path"])
        else:
            target.unlink()
            omitted.append({"path": entry["path"], "reason": "unsafe_or_missing_symlink_target"})
    return {"status": verify(repo, manifest)["status"], "destination": str(destination), "exported": exported, "omitted": omitted}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("capture", "read", "materialize", "verify"))
    parser.add_argument("--repo", default=".")
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--exclude", action="append", default=[])
    parser.add_argument("--destination")
    parser.add_argument("--path")
    parser.add_argument("--origin", choices=("index", "head"), default="index")
    args = parser.parse_args(argv)
    try:
        repo = root_for(args.repo)
        if args.command == "capture":
            target = outside_path(repo, args.manifest)
            data = capture(repo, args.exclude)
            with target.open("x", encoding="utf-8") as output:
                json.dump(data, output, ensure_ascii=True, indent=2)
                output.write("\n")
            result = {"status": "captured" if data["changes"] else "no_staged_changes", "manifest": str(target), "head": data["head"], "indexFingerprint": data["indexFingerprint"], "changedPaths": len(data["changes"]), "excludedPaths": len(data["exclusions"])}
        else:
            data = load_manifest(repo, args.manifest)
            if args.command == "read":
                if args.path is None:
                    raise ReviewError("path_required")
                sys.stdout.buffer.write(read_source(repo, data, args.path, args.origin))
                return 0
            if args.command == "materialize":
                if args.destination is None:
                    raise ReviewError("destination_required")
                result = materialize(repo, data, args.destination)
            else:
                result = verify(repo, data)
        print(json.dumps(result, ensure_ascii=True))
        return 2 if result["status"] == "outdated" else 0
    except ReviewError as error:
        print(json.dumps({"status": "outdated" if error.code == "outdated" else "error", "code": error.code}))
        return 2
    except (OSError, ValueError, KeyError, TypeError):
        # Never echo Git stderr, input content or an exception containing private paths/data.
        print(json.dumps({"status": "error", "code": "invalid_input_or_io"}))
        return 2


if __name__ == "__main__":
    sys.exit(main())
