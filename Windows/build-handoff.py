#!/usr/bin/env python3
"""Stage the offline Windows runtime and package a built Tauri installer."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile


ROOT = Path(__file__).resolve().parents[1]
TAURI = ROOT / "showcase/tauri"
RESOURCES = TAURI / "src-tauri/handoff"
SPEECH = json.loads((TAURI / "sidecar/voice-model.json").read_text())
WEBVIEW = "MicrosoftEdgeWebView2RuntimeInstallerX64.exe"
WEBVIEW_URL = "https://go.microsoft.com/fwlink/?linkid=2124701"


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def copy_or_download(target, *, source=None, url=None, checksum=None, size=None):
    def valid(path):
        return path.is_file() and (size is None or path.stat().st_size == size) and (
            checksum is None or sha256(path) == checksum
        )

    if valid(target):
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as directory:
        pending = Path(directory) / target.name
        if source is not None:
            shutil.copyfile(source, pending)
        else:
            print(f"Downloading {target.name}", flush=True)
            subprocess.run(
                ["curl", "--fail", "--silent", "--show-error", "--location", "--retry", "3",
                 "--output", str(pending), url],
                check=True,
            )
        if not valid(pending):
            raise ValueError(f"Download verification failed for {target.name}")
        pending.replace(target)


def prepare(args):
    speech = RESOURCES / "models" / SPEECH["id"]
    for entry in SPEECH["files"]:
        name = entry["name"]
        copy_or_download(speech / name, source=args.speech_dir / name if args.speech_dir else None,
                         url=SPEECH["base"] + name, size=entry["size"], checksum=entry["sha256"])
    card = args.notices / "parakeet-MODEL_CARD.md" if args.notices else None
    copy_or_download(speech / "MODEL_CARD.md", source=card,
                     url=SPEECH["base"].replace("/resolve/", "/raw/") + "README.md")
    (speech / "ready.json").write_text(json.dumps({"id": SPEECH["id"]}) + "\n", encoding="utf-8")
    print("Offline Parakeet speech resources are ready")


def source_files():
    paths = subprocess.check_output(
        ["git", "ls-files", "-z"],
        cwd=ROOT,
    )
    # Also allow these production additions in local builds before they enter the Git index.
    new_sources = {
        "Windows/build-handoff.py",
        "aws/lambda_handler.py",
        "aws/policies/winter_bot.cedar",
        "aws/template.yaml",
        "aws/winter_helper.py",
        "showcase/panel/d3-hierarchy-LICENSE",
        "showcase/panel/d3-hierarchy.min.js",
        "showcase/panel/icons/calendar.svg",
        "showcase/panel/icons/drawing.svg",
        "showcase/panel/icons/terminal.svg",
        "showcase/tauri/sidecar/aws-bedrock.mjs",
        "showcase/tauri/sidecar/deepseek.mjs",
        "showcase/tauri/sidecar/desktop-env.mjs",
        "showcase/tauri/sidecar/winter-aws.mjs",
        "showcase/tauri/sidecar/test/deepseek.test.mjs",
        "showcase/tauri/sidecar/test/winter-aws.test.mjs",
        "showcase/tauri/sidecar/voice-model.json",
    }
    names = {raw.decode() for raw in paths.split(b"\0") if raw} | new_sources
    for name in sorted(names):
        path = Path(name)
        if name in {"AGENTS.md", "LICENSE", "THIRD_PARTY_NOTICES.md", "PRIVACY.md", "SECURITY.md", "README.md", ".gitignore"} or (
            path.parts[0] in {"showcase", ".github", "aws"} or path in {
                Path("Install PAI.cmd"), Path("Windows/Install-PAI.ps1"), Path("Windows/build-handoff.py"),
                Path("Windows - Start Here.txt"), Path("Windows - First Run Check.md"), Path("REDESIGN/preview"),
            }
        ):
            full = ROOT / path
            if full.is_file() and not full.is_symlink():
                yield path, full


def pack(args):
    version = json.loads((TAURI / "src-tauri/tauri.conf.json").read_text())["version"]
    expected = f"PAI_{version}_x64-setup.exe"
    if args.installer.name != expected or not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError(f"Use the x64 installer built from this checkout, {expected}")
    downloads = args.output.resolve()
    downloads.parent.mkdir(parents=True, exist_ok=True)
    webview = args.webview or args.cache / WEBVIEW
    if args.webview is None:
        copy_or_download(webview, url=WEBVIEW_URL)
    # Keep the installer's payload and the WebView2 payload in the same archive.
    payloads = [(args.installer, expected), (webview, WEBVIEW)]
    checksums = "".join(f"{sha256(path)}  {name}\n" for path, name in payloads)
    for path, _ in payloads:
        with path.open("rb") as binary:
            if binary.read(2) != b"MZ":
                raise ValueError(f"{path} is not a Windows executable")

    with tempfile.TemporaryDirectory(dir=downloads.parent) as directory:
        scratch = Path(directory)
        source = scratch / "PAI-Source.zip"
        with ZipFile(source, "w", ZIP_DEFLATED, compresslevel=6) as output:
            for relative, path in source_files():
                output.write(path, relative.as_posix())
        pending = scratch / downloads.name
        with ZipFile(pending, "w", ZIP_STORED) as output:
            for path, name in payloads:
                output.write(path, f"PAI/Windows/{name}")
            output.writestr("PAI/Windows/SHA256.txt", checksums)
            output.write(source, f"PAI/{source.name}")
            for name in ("Install PAI.cmd", "Windows/Install-PAI.ps1", "Windows - Start Here.txt",
                         "Windows - First Run Check.md", "LICENSE", "THIRD_PARTY_NOTICES.md"):
                output.write(ROOT / name, f"PAI/{name}")
        pending.replace(downloads)
    print(f"{downloads} ({downloads.stat().st_size:,} bytes)")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    stage = modes.add_parser("prepare")
    stage.add_argument("--cache", type=Path, default=RESOURCES / "downloads")
    stage.add_argument("--speech-dir", type=Path)
    stage.add_argument("--notices", type=Path)
    bundle = modes.add_parser("pack")
    bundle.add_argument("--installer", type=Path, required=True)
    bundle.add_argument("--webview", type=Path)
    bundle.add_argument("--cache", type=Path, default=RESOURCES / "downloads")
    bundle.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.mode == "prepare":
        prepare(args)
    else:
        pack(args)


if __name__ == "__main__":
    main()
