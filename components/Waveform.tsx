"use client";
import { useEffect, useRef, useState } from "react";

export type Fade = { from: number; to: number; type: "in" | "out" };
export type Range = { from: number; to: number };

// Song volume (0 to 1) at time t. Only the faded parts are changed.
export function gainAt(t: number, fades: Fade[]) {
  const f = fades.find((x) => t >= x.from && t <= x.to);
  if (!f) return 1;
  const done = (t - f.from) / (f.to - f.from);
  return f.type === "in" ? done : 1 - done;
}

type Props = { url: string; time: number; fades: Fade[]; selection: Range | null; onSelect: (r: Range | null) => void; onSeek: (seconds: number) => void };

export default function Waveform({ url, time, fades, selection, onSelect, onSeek }: Props) {
  const start = useRef<{ x: number; t: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [song, setSong] = useState<{ peaks: number[]; length: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    setSong(null);
    setFailed(false);
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((b) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(b))
      .then((audio) => {
        const data = audio.getChannelData(0);
        const size = Math.floor(data.length / 300);
        const peaks = Array.from({ length: 300 }, (_, i) => {
          let max = 0;
          for (let j = i * size; j < (i + 1) * size; j++) max = Math.max(max, Math.abs(data[j]));
          return max;
        });
        if (!stale) setSong({ peaks, length: audio.duration });
      })
      .catch(() => !stale && setFailed(true));
    return () => { stale = true; };
  }, [url]);

  useEffect(() => {
    const c = canvas.current, g = c?.getContext("2d");
    if (!c || !g) return;
    g.clearRect(0, 0, c.width, c.height);
    if (!song) return;
    song.peaks.forEach((p, i) => {
      const t = (i / 300) * song.length;
      const h = Math.max(2, p * c.height * gainAt(t, fades)); // the shape shows the fades
      g.fillStyle = t < time ? "#f2b233" : "#c9d1c8";
      g.fillRect(i * 3, (c.height - h) / 2, 2, h);
    });
    const line = (t: number, color: string) => {
      g.fillStyle = color;
      g.fillRect((t / song.length) * c.width - 2, 0, 4, c.height);
    };
    if (selection) {
      g.fillStyle = "#4ca3ff55";
      g.fillRect((selection.from / song.length) * c.width, 0, ((selection.to - selection.from) / song.length) * c.width, c.height);
    }
    line(time, "#ffffff");
  }, [song, time, fades, selection]);

  function at(e: React.PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (song?.length ?? 0);
  }

  if (failed) return <p>The waveform could not be drawn for this file.</p>;
  return (
    <canvas ref={canvas} width={900} height={120} aria-label="Song waveform"
      style={{ order: 0, flex: "none", width: "100%", height: 120, cursor: "text", touchAction: "none" }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, t: at(e) };
        onSelect(null);
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (s && Math.abs(e.clientX - s.x) > 5) onSelect({ from: Math.min(s.t, at(e)), to: Math.max(s.t, at(e)) });
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        if (s && Math.abs(e.clientX - s.x) <= 5) onSeek(s.t); // a tap jumps, a drag selects
      }}
      onPointerCancel={() => { start.current = null; }} />
  );
}