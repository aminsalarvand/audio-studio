"use client";
import { useEffect, useRef, useState } from "react";
import { createEngine, Engine, FX, FLAT } from "../lib/engine";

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
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tracks, setTracks] = useState<Item[]>([]);
  const [current, setCurrent] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState({ time: 0, length: 0 });
  const [fx, setFx] = useState<FX>(FLAT);
  const [onMusic, setOnMusic] = useState(true);
  const [onVoice, setOnVoice] = useState(true);
  const [volume, setVolume] = useState(0.8);
  const [micLevel, setMicLevel] = useState(1);
  const [mic, setMic] = useState(false);
  const [hear, setHear] = useState(false);
  const [recording, setRecording] = useState(false);
  const [takes, setTakes] = useState<Item[]>([]);
  const [error, setError] = useState("");

  // Audio can only start after a click or key press, so build the engine on first use.
  function get() {
    if (!engine.current) {
      const e = createEngine();
      e.player.volume = volume;
      e.micGain.gain.value = micLevel;
      e.music.apply(onMusic ? fx : FLAT);
      e.voice.apply(onVoice ? fx : FLAT);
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
    setCurrent(i);
    e.player.src = list[i].url;
    e.player.play().catch(() => setError("This file could not be played. Try an MP3 or WAV."));
  }

  useEffect(() => {
    const e = engine.current;
    if (e) e.player.onended = () => current + 1 < tracks.length && play(current + 1);
  });

  useEffect(() => {
    engine.current?.music.apply(onMusic ? fx : FLAT);
    engine.current?.voice.apply(onVoice ? fx : FLAT);
  }, [fx, onMusic, onVoice]);

  useEffect(() => {
    let frame = 0;
    const data = new Uint8Array(1024);
    function draw() {
      frame = requestAnimationFrame(draw);
      const c = canvas.current, g = c?.getContext("2d");
      if (!c || !g) return;
      data.fill(128);
      engine.current?.analyser.getByteTimeDomainData(data);
      g.clearRect(0, 0, c.width, c.height);
      g.strokeStyle = "#f2b233";
      g.lineWidth = 2;
      g.beginPath();
      data.forEach((v, i) => g.lineTo((i / 1023) * c.width, (v / 255) * c.height));
      g.stroke();
    }
    draw();
    return () => {
      cancelAnimationFrame(frame);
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

  function toggleRecord() {
    if (recording) {
      recorder.current?.stop();
      setRecording(false);
      return;
    }
    const r = new MediaRecorder(get().record.stream);
    const chunks: Blob[] = [];
    r.ondataavailable = (ev) => chunks.push(ev.data);
    r.onstop = () => {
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
        <canvas ref={canvas} width={900} height={90} aria-label="Sound wave" />
        <button className={recording ? "rec on" : "rec"} onClick={toggleRecord}>
          {recording ? "Stop recording" : "Record"}
        </button>
      </header>
      {error && <p className="error" role="alert">{error}</p>}

      <div className="decks">
        <section>
          <h2>Music</h2>
          <label className="file">
            Add songs
            <input type="file" accept="audio/*,.mp3,.m4a,.wav,.aac" multiple onChange={(e) => addFiles(e.target.files)} />          </label>
          <ol>
            {tracks.map((t, i) => (
              <li key={t.url}>
                <button className={i === current ? "track active" : "track"} onClick={() => play(i)}>{t.name}</button>
              </li>
            ))}
          </ol>
          {!tracks.length && <p>Add audio files from your device to start playing.</p>}
          <button disabled={!tracks.length} onClick={() => {
            if (current < 0) return play(0);
            const p = get().player;
            if (p.paused) p.play(); else p.pause();
          }}>{playing ? "Pause" : "Play"}</button>
          <label>{clock(pos.time)} / {clock(pos.length)}
            <input type="range" min={0} max={pos.length || 1} step={0.1} value={pos.time}
              onChange={(e) => { get().player.currentTime = +e.target.value; }} />
          </label>
          <label>Music volume
            <input type="range" min={0} max={1} step={0.01} value={volume}
              onChange={(e) => { setVolume(+e.target.value); get().player.volume = +e.target.value; }} />
          </label>
        </section>

        <section>
          <h2>Microphone</h2>
          <button onClick={toggleMic}>{mic ? "Turn mic off" : "Turn mic on"}</button>
          <label>Mic level
            <input type="range" min={0} max={2} step={0.01} value={micLevel}
              onChange={(e) => { setMicLevel(+e.target.value); get().micGain.gain.value = +e.target.value; }} />
          </label>
          <label className="check">
            <input type="checkbox" checked={hear}
              onChange={(e) => { setHear(e.target.checked); get().monitor.gain.value = e.target.checked ? 1 : 0; }} />
            Hear myself (use headphones)
          </label>
          <h2>Takes</h2>
          {!takes.length && <p>Press Record to capture your mic and music together.</p>}
          {takes.map((t) => (
            <div key={t.url} className="take">
              <audio controls src={t.url} />
              <a href={t.url} download={t.name}>Download {t.name}</a>
            </div>
          ))}
        </section>
      </div>

      <section>
        <h2>Effects</h2>
        <div className="row">
          {Object.entries(PRESETS).map(([name, p]) => (
            <button key={name} onClick={() => { get(); setFx(p); }}>{name}</button>
          ))}
          <label className="check"><input type="checkbox" checked={onMusic} onChange={(e) => setOnMusic(e.target.checked)} />On music</label>
          <label className="check"><input type="checkbox" checked={onVoice} onChange={(e) => setOnVoice(e.target.checked)} />On mic</label>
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
    </main>
  );
}
