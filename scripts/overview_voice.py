"""Run: python3 scripts/overview_voice.py (re-run until it reports no failures).
Voice sources/overview/tour.txt into overview/voice and overview/zh/voice with the series' edge voices,
reusing make_voice.py's pronunciation rules. Only lines whose text changed are re-made."""
import sys, os, re, json, hashlib, subprocess, time, tempfile, importlib.util
AT = os.path.expanduser("~/.claude/skills/animated-talk/scripts/make_voice.py")
spec = importlib.util.spec_from_file_location("mv", AT); mv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mv)
EXE = os.path.join(mv.TTS, "edge-venv/bin/edge-tts")
ROOT = os.path.expanduser("~/Desktop/infra201")
rows = [l.split("|") for l in open(os.path.join(ROOT, "sources/overview/tour.txt"), encoding="utf-8").read().splitlines() if l]
idx = {}
lines = []
for key, en, zh in rows:
    k = idx.get(key, 0); idx[key] = k + 1
    lines.append((f"{key}-{k}", en, zh))
cache_p = os.path.join(ROOT, "sources", "overview", "voice-cache.json")
cache = json.load(open(cache_p)) if os.path.exists(cache_p) else {}
def make(text, voice, rate, dst):
    with tempfile.TemporaryDirectory() as tmp:
        raw = os.path.join(tmp, "a.mp3")
        for k in range(6):
            r = subprocess.run([EXE, "--voice", voice, *( [f"--rate={rate:+d}%"] if rate else [] ), "--text", text, "--write-media", raw], capture_output=True)
            if r.returncode == 0 and os.path.exists(raw) and os.path.getsize(raw) > 3000:
                subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-c", "1", "-b", "48000", raw, dst], check=True)
                return True
            time.sleep(3 + 4 * k)
    return False
bad = []
for name, en, zh in lines:
    for lang, text, voice, rate, out, rules in (("en", en, "en-US-AndrewMultilingualNeural", 0, "overview/voice", mv.SAY),
                                                 ("zh", zh, "zh-CN-YunjianNeural", -4, "overview/zh/voice", mv.SAY_ZH)):
        line = mv.spoken(text, rules)
        key = hashlib.sha1(f"{voice}|{rate}|{line}".encode()).hexdigest()
        dst = os.path.join(ROOT, out, name + ".m4a")
        if cache.get(lang + ":" + name) == key and os.path.exists(dst):
            continue
        if make(line, voice, rate, dst):
            cache[lang + ":" + name] = key; json.dump(cache, open(cache_p, "w"), indent=1); print("made", lang, name)
        else:
            bad.append((lang, name)); print("NO AUDIO", lang, name)
print("failed:", bad)
