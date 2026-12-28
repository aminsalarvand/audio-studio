"use client";
import { useEffect, useRef, useState } from "react";
import MicWave from "../components/MicWave";
import { createEngine, Engine, FX, FLAT } from "../lib/engine";
import Waveform, { gainAt, Fade, Range } from "../components/Waveform";

type Item = { name: string; url: string };
const CONTROLS: [keyof FX, string, number, number, number, string][] = [
  ["cutoff", "Filter", 200, 20000, 100, "Hz"],
  ["drive", "Distortion", 0, 1, 0.01, ""],
  ["low", "Bass", -12, 12, 1, "dB"],
  ["mid", "Mid", -12, 12, 1, "dB"],
  ["high", "Treble", -12, 12, 1, "dB"],
  ["delay", "Echo", 0, 1, 0.01, ""],
  ["time", "Echo time", 0.05, 1, 0.01, "s"],
  ["reverb", "Reverb", 0, 1.5, 0.01, ""],
];
const PRESETS: Record<string, FX> = {
  Clean: FLAT,
  Hall: { ...FLAT, reverb: 0.8 },
  Echo: { ...FLAT, delay: 0.6, time: 0.35 },
  Radio: { ...FLAT, cutoff: 3000, drive: 0.15, low: -10, mid: 6 },
  "Lo-fi": { ...FLAT, cutoff: 4500, drive: 0.1, low: 4, reverb: 0.2 },
};

export default function Studio() {
  const engine = useRef<Engine | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const [tracks, setTracks] = useState<Item[]>([]);
  const [current, setCurrent] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState({ time: 0, length: 0 });
  const [musicFx, setMusicFx] = useState<FX>(FLAT);
  const [voiceFx, setVoiceFx] = useState<FX>(FLAT);
  const [target, setTarget] = useState<"Music" | "Mic">("Music");
  const fx = target === "Music" ? musicFx : voiceFx;
  const setFx = target === "Music" ? setMusicFx : setVoiceFx;
  const [volume, setVolume] = useState(0.8);
  const [micLevel, setMicLevel] = useState(1);
  const [mic, setMic] = useState(false);
  const [recording, setRecording] = useState(false);
  const [takes, setTakes] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("Music");
  const overSong = useRef(false);
  const wired = useRef(new WeakSet<HTMLMediaElement>());
  const [allFades, setAllFades] = useState<Record<string, Fade[]>>({});
  const [picked, setPicked] = useState<(Range & { url: string }) | null>(null);
  const url = tracks[current]?.url;
  const fades = allFades[url] ?? [];
  const selection = picked?.url === url ? picked : null;

  // Keep the song volume following the chosen fade points.
  useEffect(() => {
    const id = setInterval(() => {
      const e = engine.current;
      if (e) e.fade.gain.setTargetAtTime(gainAt(e.player.currentTime, fades), e.ctx.currentTime, 0.02);
    }, 30);
    return () => clearInterval(id);
  });

  function addFade(type: "in" | "out") {
    if (!selection) return;
    const { from, to } = selection;
    const others = fades.filter((f) => f.to <= from || f.from >= to); // a new fade replaces overlapping ones
    setAllFades({ ...allFades, [url]: [...others, { from, to, type }] });
    setPicked(null);
  }

  // Audio can only start after a click or key press, so build the engine on first use.
  function get() {
    if (!engine.current) {
      const e = createEngine();
      e.level.gain.value = volume;
      e.micGain.gain.value = micLevel;
      e.music.apply(musicFx);
      e.voice.apply(voiceFx);
      e.take.apply(voiceFx);
      e.player.onplay = () => setPlaying(true);
      e.player.onpause = () => setPlaying(false);
      e.player.ontimeupdate = e.player.onloadedmetadata = () =>
        setPos({ time: e.player.currentTime, length: e.player.duration || 0 });
      engine.current = e;
    }
    engine.current.ctx.resume();
    return engine.current;
  }

  function play(i: number, list = tracks) {
    const e = get();
    overSong.current = false;
    setCurrent(i);
    e.player.src = list[i].url;
    e.player.play().catch(() => setError("This file could not be played. Try an MP3 or WAV."));
  }

  useEffect(() => {
    const e = engine.current;
    if (e) e.player.onended = () => {
      if (overSong.current) { overSong.current = false; stopRecording(); }
      else if (current + 1 < tracks.length) play(current + 1);
    };
  });

  useEffect(() => {
    engine.current?.music.apply(musicFx);
    engine.current?.voice.apply(voiceFx);
    engine.current?.take.apply(voiceFx);
  }, [musicFx, voiceFx]);

  useEffect(() => {
    return () => {
      if (recorder.current?.state === "recording") recorder.current.stop();
      engine.current?.close();
      engine.current = null;
    };
  }, []);

  function addFiles(files: FileList | null) {
    if (!files) return;
    const added = Array.from(files, (f) => ({ name: f.name, url: URL.createObjectURL(f) }));
    setTracks((t) => [...t, ...added]);
  }

  async function toggleMic() {
    const e = get();
    setError("");
    if (mic) {
      e.micOff();
      setMic(false);
      return;
    }
    try {
      await e.micOn();
      setMic(true);
    } catch {
      setError("Microphone is blocked or missing. Allow it in your browser, then try again.");
    }
  }

  function togglePlay() {
    if (current < 0) return play(0);
    const p = get().player;
    if (p.paused) p.play(); else p.pause();
  }

  async function recordOver() {
    const e = get();
    setError("");
    play(current < 0 ? 0 : current); // start inside the tap so iPhone allows it
    try {
      if (!mic) { await e.micOn(); setMic(true); }
    } catch {
      e.player.pause();
      setError("Microphone is blocked or missing. Allow it in your browser, then try again.");
      return;
    }
    e.player.currentTime = 0;
    overSong.current = true;
    startRecording();
  }

  function stopRecording() {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  function startRecording() {
    if (recorder.current?.state === "recording") return;
    const r = new MediaRecorder(get().record.stream);
    const chunks: Blob[] = [];
    r.ondataavailable = (ev) => chunks.push(ev.data);
    r.onstop = () => {
      setRecording(false);
      const blob = new Blob(chunks, { type: r.mimeType });
      const ext = r.mimeType.includes("mp4") ? "m4a" : r.mimeType.includes("ogg") ? "ogg" : "webm";
      setTakes((t) => [...t, { name: `take-${t.length + 1}.${ext}`, url: URL.createObjectURL(blob) }]);
    };
    r.start();
    recorder.current = r;
    setRecording(true);
  }

  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  return (
    <main>
      <header>
        <h1>Audio Studio</h1>
        <div style={{ gridColumn: "1 / -1", gridRow: 2, flex: "1 1 300px", minWidth: 0, minHeight: 120, display: "flex", alignItems: "center", justifyContent: "center", background: "#142024", borderRadius: 8 }}>
          {url ? (
            <div style={{ width: "100%", position: "relative" }}>
              <Waveform url={url} time={pos.time} fades={fades} selection={selection}
                onSelect={(r) => setPicked(r && { ...r, url })} onSeek={(t) => { get().player.currentTime = t; }} />
              <span style={{ position: "absolute", top: 4, right: 6, padding: "1px 6px", borderRadius: 4, background: "#142024cc", pointerEvents: "none" }}>
                {clock(pos.time)} / {clock(pos.length)}
              </span>
            </div>
          )
            : <p>Tap a song to see its waveform.</p>}
        </div>
        <button className={recording ? "rec on" : "rec"} onClick={() => (recording ? stopRecording() : startRecording())}>
          {recording ? "Stop recording" : "Record"}
        </button>
        {url && (
          <div style={{ gridColumn: "1 / -1", order: 2, flexBasis: "100%", display: "grid", gap: 6 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
              <button disabled={!selection} onClick={() => addFade("in")}>Fade in</button>
              <button disabled={!selection} onClick={() => addFade("out")}>Fade out</button>
              <button disabled={!fades.length} onClick={() => setAllFades({ ...allFades, [url]: [] })}>Remove fades</button>
            </div>
            <p style={{ fontSize: ".9rem" }}>
              {selection ? `Selected ${clock(selection.from)} to ${clock(selection.to)}` : "Drag across the waveform to select a part."}
            </p>
          </div>
        )}
      </header>
      {error && <p className="error" role="alert">{error}</p>}

      <div className="decks">
        <section hidden={tab !== "Music"}>
          <h2>Music</h2>
          <label className="file">
            Add songs
            <input type="file" accept="audio/*,.mp3,.m4a,.wav,.aac" multiple onChange={(e) => addFiles(e.target.files)} />
          </label>
          <ol>
            {tracks.map((t, i) => (
              <li key={t.url}>
                <button className={i === current ? "track active" : "track"} onClick={() => play(i)}>{t.name}</button>
              </li>
            ))}
          </ol>
          <button disabled={!tracks.length} onClick={togglePlay}>{playing ? "Pause" : "Play"}</button>
          <div style={{ display: "grid", gap: 10 }}>
            <button disabled={!tracks.length || recording} onClick={recordOver}>Record over this song</button>
            <label>Music volume
              <input type="range" min={0} max={1} step={0.01} value={volume}
                onChange={(e) => { setVolume(+e.target.value); get().level.gain.value = +e.target.value; }} />
            </label>
          </div>
        </section>

        <section hidden={tab !== "Mic"}>
          <h2>Microphone</h2>
          <button onClick={toggleMic}>{mic ? "Turn mic off" : "Turn mic on"}</button>
          <MicWave engine={mic ? engine.current : null} />
          <label>Mic level
            <input type="range" min={0} max={2} step={0.01} value={micLevel}
              onChange={(e) => { setMicLevel(+e.target.value); get().micGain.gain.value = +e.target.value; }} />
          </label>
          {takes.map((t) => (
            <div key={t.url} className="take">
              <audio controls src={t.url} onPlay={(ev) => {
                const el = ev.currentTarget, e = get();
                if (wired.current.has(el)) return;
                e.ctx.createMediaElementSource(el).connect(e.take.input);
                wired.current.add(el);
              }} />
              <a href={t.url} download={t.name}>Download {t.name}</a>
            </div>
          ))}
        </section>
      </div>

      <section hidden={tab !== "Effects"}>
        <h2>Effects</h2>
        <div className="row">
          {(["Music", "Mic"] as const).map((name) => (
            <button key={name} aria-pressed={target === name} onClick={() => setTarget(name)}
              style={target === name ? { background: "#f2b233", color: "#142024" } : undefined}>{name} effects</button>
          ))}
        </div>
        <div className="row">
          {Object.entries(PRESETS).map(([name, p]) => (
            <button key={name} onClick={() => { get(); setFx(p); }}>{name}</button>
          ))}
        </div>
        <div className="faders">
          {CONTROLS.map(([key, name, min, max, step, unit]) => (
            <label key={key}>
              <span>{name}</span>
              <input type="range" min={min} max={max} step={step} value={fx[key]}
                onChange={(e) => { get(); setFx({ ...fx, [key]: +e.target.value }); }} />
              <span>{fx[key]} {unit}</span>
            </label>
          ))}
        </div>
      </section>

      <nav>
        {["Music", "Mic", "Effects"].map((name) => (
          <button key={name} aria-current={tab === name ? "page" : undefined} onClick={() => setTab(name)}>{name}</button>
        ))}
      </nav>
    </main>
  );
}