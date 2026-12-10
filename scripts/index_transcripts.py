#!/usr/bin/env python3
"""
Whisper (faster-whisper) を使って全音声ファイルの文単位タイムスタンプを生成し、
public/data/<course>/course.json の各パートに timedSentences を書き込む。
"""

import argparse
import json
import re
import time
from pathlib import Path
from faster_whisper import WhisperModel

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / 'public' / 'data'
AUDIO_DIR = ROOT / 'public' / 'audio'


def split_script_into_sentences(script: str) -> list[dict]:
  """原文 script を段落・文単位に分割する。"""
  paragraphs = [p.strip() for p in re.split(r'\n\s*\n', script.strip()) if p.strip()]
  items: list[dict] = []
  for p_idx, para in enumerate(paragraphs):
    # 「。」、「？」、「！」の直後で文を分割（括弧閉じ直前などはそのまま残す）
    parts = re.split(r'(?<=[。？！])', para)
    sentences = [s.strip() for s in parts if s.strip()]
    for s_idx, sent in enumerate(sentences):
      items.append({
        'text': sent,
        'paragraphBreak': p_idx > 0 and s_idx == 0,
      })
  return items


def norm_len(text: str) -> int:
  """句読点や空白を除いた発話文字数の近似。"""
  cleaned = re.sub(r'[\s、。？！「」『』（）\(\)・：:,.\n]', '', text)
  return max(1, len(cleaned))


def align_sentences_with_whisper(
  sentences: list[dict],
  whisper_segs: list[tuple[float, float, str]],
  total_duration: float,
) -> list[dict]:
  """
  Whisper セグメントの累積文字数タイムラインを使って、
  原文の文リストに start / end（秒）を割り当てる。
  """
  if not sentences:
    return []

  sent_lens = [norm_len(s['text']) for s in sentences]
  total_sent_len = sum(sent_lens)

  if not whisper_segs:
    # フォールバック：均等配分
    cur = 0.0
    result = []
    for s, sl in zip(sentences, sent_lens):
      dur = total_duration * (sl / total_sent_len)
      result.append({
        'start': round(cur, 2),
        'end': round(min(total_duration, cur + dur), 2),
        'text': s['text'],
        **({'paragraphBreak': True} if s.get('paragraphBreak') else {}),
      })
      cur += dur
    return result

  # Whisper セグメントの文字数と時刻の累積ポイント列を作成
  w_lens = [norm_len(t) for _, _, t in whisper_segs]
  total_w_len = sum(w_lens)

  # (累積割合 0..1, 時刻) のアンカー列
  anchors: list[tuple[float, float]] = [(0.0, max(0.0, whisper_segs[0][0]))]
  acc = 0
  for (st, ed, _), wl in zip(whisper_segs, w_lens):
    # セグメント開始点と終了点を登録
    anchors.append((acc / total_w_len, st))
    acc += wl
    anchors.append((acc / total_w_len, ed))
  anchors.append((1.0, max(whisper_segs[-1][1], total_duration)))

  def ratio_to_time(r: float) -> float:
    r = max(0.0, min(1.0, r))
    for i in range(len(anchors) - 1):
      r0, t0 = anchors[i]
      r1, t1 = anchors[i + 1]
      if r <= r1:
        if r1 <= r0:
          return t1
        alpha = (r - r0) / (r1 - r0)
        return t0 + alpha * (t1 - t0)
    return anchors[-1][1]

  result = []
  acc_s = 0
  prev_end = 0.0
  for idx, (s, sl) in enumerate(zip(sentences, sent_lens)):
    r_start = acc_s / total_sent_len
    acc_s += sl
    r_end = acc_s / total_sent_len

    st = max(prev_end, ratio_to_time(r_start))
    ed = max(st + 0.3, ratio_to_time(r_end))
    if idx == len(sentences) - 1 and total_duration > st:
      ed = total_duration
    ed = min(total_duration if total_duration > 0 else ed, ed)
    st = min(st, ed)

    entry = {
      'start': round(st, 2),
      'end': round(ed, 2),
      'text': s['text'],
    }
    if s.get('paragraphBreak'):
      entry['paragraphBreak'] = True
    result.append(entry)
    prev_end = ed

  return result


def process_course(course_id: str, model: WhisperModel) -> None:
  json_path = DATA_DIR / course_id / 'course.json'
  data = json.loads(json_path.read_text(encoding='utf-8'))

  total_parts = sum(len(ch.get('parts', [])) for ch in data.get('chapters', []))
  done = 0
  t_course = time.time()

  for ch in data.get('chapters', []):
    for part in ch.get('parts', []):
      done += 1
      audio_rel = part['audioPath']  # e.g. audio/sonpo-kiso/ch01_p01.mp3
      audio_path = ROOT / 'public' / audio_rel
      script = part.get('script', '')
      duration = float(part.get('durationSec', 0) or 0)

      sentences = split_script_into_sentences(script)
      t0 = time.time()
      segments, info = model.transcribe(str(audio_path), language='ja', vad_filter=True)
      w_segs = [(float(s.start), float(s.end), s.text) for s in segments]
      if duration <= 0 and info.duration:
        duration = float(info.duration)

      part['timedSentences'] = align_sentences_with_whisper(sentences, w_segs, duration)
      print(
        f'[{course_id}] ({done}/{total_parts}) {part["id"]}: '
        f'{len(part["timedSentences"])} sentences in {time.time() - t0:.1f}s',
        flush=True,
      )

  json_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
  print(f'[OK] Updated {json_path} in {time.time() - t_course:.1f}s', flush=True)


def main() -> None:
  parser = argparse.ArgumentParser()
  parser.add_argument('--courses', nargs='+', required=True, help='Course IDs to process')
  parser.add_argument('--model', default='tiny', help='Whisper model size')
  parser.add_argument('--threads', type=int, default=4, help='CPU threads')
  args = parser.parse_args()

  t0 = time.time()
  model = WhisperModel(args.model, device='cpu', compute_type='int8', cpu_threads=args.threads)
  print(f'Loaded Whisper({args.model}) in {time.time() - t0:.2f}s', flush=True)

  for cid in args.courses:
    process_course(cid, model)


if __name__ == '__main__':
  main()
