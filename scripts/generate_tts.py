#!/usr/bin/env python3
"""
Generate MP3 audio files from data/<course_id>/course.json using edge-tts,
and update durationSec in course.json automatically via ffprobe.

Usage:
  uvx --from edge-tts python3 scripts/generate_tts.py --course sonpo-kiso
  # Or with specific chapters:
  uvx --from edge-tts python3 scripts/generate_tts.py --course sonpo-kiso --chapter 1
"""

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT_DIR / "public"
DEFAULT_VOICE = "ja-JP-NanamiNeural"


def get_duration_sec(mp3_path: Path) -> int:
    res = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(mp3_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return max(1, round(float(res.stdout.strip())))


def synthesize(text: str, out_path: Path, voice: str = DEFAULT_VOICE) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".txt", delete=False) as tmp:
        tmp.write(text.strip() + "\n")
        tmp_path = Path(tmp.name)
    try:
        subprocess.run(
            [
                "edge-tts",
                "--voice",
                voice,
                "--file",
                str(tmp_path),
                "--write-media",
                str(out_path),
            ],
            check=True,
        )
    finally:
        tmp_path.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate TTS audio for a course")
    parser.add_argument("--course", required=True, help="Course ID under data/")
    parser.add_argument("--chapter", type=int, default=None, help="Only process specific chapter number")
    parser.add_argument("--force", action="store_true", help="Regenerate even if MP3 already exists")
    args = parser.parse_args()

    course_json_path = PUBLIC_DIR / "data" / args.course / "course.json"
    if not course_json_path.exists():
        print(f"Error: {course_json_path} not found", file=sys.stderr)
        return 1

    course_data = json.loads(course_json_path.read_text(encoding="utf-8"))
    changed = False

    for chapter in course_data.get("chapters", []):
        if args.chapter is not None and chapter.get("number") != args.chapter:
            continue
        for part in chapter.get("parts", []):
            script = part.get("script", "").strip()
            audio_rel = part.get("audioPath")
            if not script or not audio_rel:
                continue
            audio_path = PUBLIC_DIR / audio_rel
            voice = part.get("voice", DEFAULT_VOICE)

            if args.force or not audio_path.exists():
                print(f"[TTS] Generating {audio_rel} ({voice})...")
                synthesize(script, audio_path, voice=voice)
                changed = True
            else:
                print(f"[SKIP] {audio_rel} already exists")

            if audio_path.exists():
                dur = get_duration_sec(audio_path)
                if part.get("durationSec") != dur:
                    part["durationSec"] = dur
                    changed = True

    if changed:
        course_json_path.write_text(
            json.dumps(course_data, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"[OK] Updated {course_json_path}")
    else:
        print("[OK] No changes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
