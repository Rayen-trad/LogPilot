"""Voice-over with ElevenLabs: one continuous take per chapter, so it flows like speech.
The picture follows the voice: src/voice.json stores when each beat (= one shot) starts.

    python voice.py                 shows the length and the cost, sends nothing
    python voice.py go [voice_id]   records what changed into public/voice/

The key is read from ELEVENLABS_API_KEY (environment or ../.env). It is never printed.
[words in brackets] are acting directions for the v3 model, they are not spoken."""
import base64, hashlib, json, os, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent
OUT = ROOT / "public" / "voice"
MODEL = "eleven_v3"
GEORGE = "JBFqnCBsd6RMkjVDRZzb"
# name -> beats
TAKES = {
    # the promo: short lines placed on the music
    "p1": ["[curious] A small online shop. Thirteen hundred log lines, every minute."],
    "p2": ["[serious] And something just broke."],
    "p3": ["[whispers] Where?"],
    "p4": ["[confident] Meet LogPilot."],
    "p5": ["[mischievously] I just killed the payments. Let's see how long it takes to notice."],
    "p6": ["[impressed] Nine and a half seconds!"],
    "p7": ["[confident] Three services down. One incident. And it knows exactly where it started."],
    "p8": ["[curious] Ask it why... and it answers from the live logs."],
    "p9": ["[confident] Every claim has a source. Down to the exact line."],
    "p10": ["[excited] Eleven thousand lines a second. Twenty-two seconds to catch a failure. And zero lines lost."],
    "p11": ["[confident] This is LogPilot. Let me show you how it works."],
    # the full demo
    "c1": ["[curious] So, what's under the hood? Every service writes what it does in a log file. Thousands of lines that nobody has time to read.",
           "Filebeat grabs each new line as soon as it's written, and hands it to Kafka.",
           "Kafka is the safety net. If anything after it stops, the lines simply wait there.",
           "Logstash cuts the raw text into fields: the time, the service, the level, the message.",
           "And Elasticsearch makes all of it searchable.",
           "[excited] Now, the interesting part! Spark reads the same stream, learns what a normal minute looks like, and raises its hand when something is off.",
           "But one failure can trigger dozens of alerts. So the incident manager puts them together, and looks for the service where it all started.",
           "Open incidents live in Redis, ready to be read at any moment.",
           "The RAG indexer turns the logs into short passages that you can search by meaning.",
           "[confident] And the copilot uses all of that... to answer you."],
    "c2": ["[warmly] Here's the shop on a good day. Four services, ten customers, and not a single error.",
           "Every chart you see is built from the real logs, and refreshed every ten seconds.",
           "[mischievously] It's calm. A bit too calm. So let's ruin it."],
    "c3": ["[mischievously] One command, and the payment provider is gone.",
           "[serious] Look at the left. Payments times out. Orders can't be paid, so they fail. And the customer? They just get an error.",
           "Nobody is watching the dashboard. The clock is running...",
           "[excited] And there it is! Nine and a half seconds, and the incident is open.",
           "Now look closely. Three services are failing, but LogPilot didn't open three incidents. It opened one.",
           "[curious] So how does it find the culprit? It knows who depends on whom. The gateway needs orders. Orders needs payments. And behind payments, nothing else is broken.",
           "[confident] So that's your origin: payments."],
    "c4": ["[curious] Okay, but why? Well... I just ask.",
           "While we wait, it searches the logs twice: once by keywords, and once by meaning. And it always adds the incidents that are open right now.",
           "Then the language model writes the answer, with one strict rule: use only what was found. If the logs don't say it, it has to admit it.",
           "[excited] And see these little numbers? Each one is a receipt! I click on it, and I get the passage behind the sentence.",
           "One more click, and here are the original lines, in Kibana. Same minute, same error.",
           "[confident] So you don't have to trust the AI. You can check it."],
    "c5": ["[sighs] After a failure, somebody has to write the report. And nobody likes that part.",
           "[confident] Here, it's one click.",
           "It writes what happened, when it started, who was affected, where it came from, and the log lines that prove it.",
           "It's a first draft, sure. But a draft with evidence."],
    "c6": ["Let's bring the payment provider back. LogPilot doesn't celebrate too early. It waits for a few quiet minutes, just to be sure...",
           "[warmly] No new errors. Incident closed."],
    "c7": ["[curious] But wait. What if LogPilot itself breaks? Let's find out.",
           "[serious] I stop Logstash, for thirty seconds. Nothing gets indexed anymore, and the new lines pile up in Kafka.",
           "Then I start it again, and it picks up right where it stopped.",
           "You can even see the scar on this chart. The late lines arrive all at once, and then the delay drops back to normal.",
           "[confident] I repeated this with two hundred thousand lines, stopping Logstash, then Spark, then Kafka. Two hundred thousand in, two hundred thousand out. And every line has its own fingerprint, so nothing is counted twice."],
    "c8": ["[curious] So, does it hold up? For ingestion alone, eleven thousand lines per second. That's twice my target.",
           "Twenty-two seconds to notice a failure, on average.",
           "Zero lines lost.",
           "And twenty-two good answers out of twenty-five.",
           "[serious] Is it perfect? No. With everything running on one laptop, it drops to about four thousand lines per second.",
           "And adding more Logstash didn't make it faster, because the processor was already full. To go further, it needs more machines.",
           "But all the other targets were reached."],
    "c9": ["[warmly] That's LogPilot. It reads the logs, so you don't have to."],
}
spoken = lambda t: re.sub(r"\[[^\]]*\]\s*", "", t)

def key():
    k = os.getenv("ELEVENLABS_API_KEY")
    env = ROOT.parent / ".env"
    if not k and env.exists():
        k = next((l.split("=", 1)[1].strip().strip("\"'") for l in env.read_text(encoding="utf-8").splitlines() if l.startswith("ELEVENLABS_API_KEY=")), None)
    return k or sys.exit("No ELEVENLABS_API_KEY in the environment or in .env")

def record(client, voice, beats):
    """-> mp3 bytes, [start of each beat], end of the last word"""
    text = " ".join(beats)
    r = client.text_to_speech.convert_with_timestamps(text=text, voice_id=voice, model_id=MODEL, output_format="mp3_44100_128", voice_settings={"stability": 0.5})
    a = r.alignment
    chars, t0, t1 = "".join(a.characters), a.character_start_times_seconds, a.character_end_times_seconds
    starts, pos = [], 0
    for b in beats:
        words = spoken(b)[:12]  # find the beat by its first spoken letters
        i = chars.index(words, pos); starts.append(round(t0[i], 3)); pos = i + 1
    return base64.b64decode(r.audio_base_64), starts, round(t1[-1], 3)

def tighten(name, starts, gap=0.26, beat_gap=0.38):
    """Shorten the silences (the model breathes for about a second between sentences). Returns moved beat starts and the new length."""
    import subprocess, wave, numpy as np
    raw, dst = OUT / f"{name}.raw.wav", OUT / f"{name}.wav"
    subprocess.run(f'npx remotion ffmpeg -y -loglevel error -i "{OUT / name}.mp3" -ac 1 -ar 44100 "{raw}"', shell=True, check=True, cwd=ROOT)
    with wave.open(str(raw)) as w: x = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(float)
    raw.unlink()
    H = 441; n = len(x) // H
    loud = np.sqrt((x[:n*H].reshape(n, H) ** 2).mean(1)) > 0.012 * 32768
    on = np.flatnonzero(loud); cuts = [(0, max(0, on[0] - 4))]
    for a, b in zip(on[:-1], on[1:]):
        keep = beat_gap if any(a / 100 - .1 <= t <= b / 100 + .15 for t in starts[1:]) else gap
        if (b - a) / 100 > keep: m = int(keep * 100); cuts.append((a + int(m * .6), b - (m - int(m * .6))))
    cuts.append((min(n, on[-1] + 25), n))
    out, pos = [], 0
    fade = np.linspace(0, 1, 220)
    for a, b in cuts + [(n, n)]:
        seg = x[pos*H:a*H].copy()
        if len(seg) > 440: seg[:220] *= fade; seg[-220:] *= fade[::-1]
        out.append(seg); pos = b
    y = np.concatenate(out)
    with wave.open(str(dst), "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(44100); w.writeframes(y.astype("<i2").tobytes())
    move = lambda t: t - sum(max(0, min(t, b / 100) - a / 100) for a, b in cuts)
    return [round(max(0, move(t)), 2) for t in starts], round(len(y) / 44100, 2)

def main():
    n = sum(len(" ".join(b)) for b in TAKES.values())
    if sys.argv[1:2] != ["go"]:
        for k, b in TAKES.items(): print(k, f"~{len(spoken(' '.join(b))) / 15:.0f} s")
        print(f"full demo ~{sum(len(spoken(' '.join(b))) for k, b in TAKES.items() if k[0] == 'c') / 15:.0f} s of speech, {n} characters = about as many credits"); return
    from elevenlabs.client import ElevenLabs
    voice, client = (sys.argv[2] if len(sys.argv) > 2 else GEORGE), ElevenLabs(api_key=key())
    dst = ROOT / "src" / "voice.json"
    old = json.loads(dst.read_text()) if dst.exists() else {}
    old, sent = old if isinstance(old, dict) else {}, 0
    for k, beats in TAKES.items():
        h = hashlib.sha1(f"{voice}{MODEL}{beats}".encode()).hexdigest()
        if old.get(k, {}).get("hash") == h and (OUT / f"{k}.mp3").exists(): continue
        mp3, starts, end = record(client, voice, beats)
        (OUT / f"{k}.mp3").write_bytes(mp3); sent += len(" ".join(beats))
        old[k] = {"hash": h, "starts": starts, "end": end}
        dst.write_text(json.dumps(old, indent=1) + "\n"); print(k, starts, end, flush=True)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as ex:
        for k, (b, d) in zip(old, ex.map(lambda k: tighten(k, old[k]["starts"]), old)): old[k].update(beats=b, len=d)
    dst.write_text(json.dumps(old, indent=1) + "\n")
    for k in old: print(k, old[k]["beats"], old[k]["len"])
    print("full demo", round(sum(v["len"] for k, v in old.items() if k[0] == "c")), "s of voice, characters sent:", sent)

if __name__ == "__main__":
    main()
