"use client";
import { useEffect, useRef } from "react";
import type { Engine } from "../lib/engine";

// Live drawing of the microphone, including mic level and effects.
export default function MicWave({ engine }: { engine: Engine | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const analyser = engine?.ctx.createAnalyser();
    if (analyser) { analyser.fftSize = 1024; engine!.voice.out.connect(analyser); }
    const data = new Uint8Array(1024).fill(128); // flat line while the mic is off
    let frame = 0;
    function draw() {
      frame = requestAnimationFrame(draw);
      const c = canvas.current, g = c?.getContext("2d");
      if (!c || !g) return;
      analyser?.getByteTimeDomainData(data);
      g.clearRect(0, 0, c.width, c.height);
      g.strokeStyle = "#f2b233";
      g.lineWidth = 3;
      g.beginPath();
      data.forEach((v, i) => g.lineTo((i / (data.length - 1)) * c.width, (v / 255) * c.height));
      g.stroke();
    }
    draw();
    return () => {
      cancelAnimationFrame(frame);
      try { if (analyser) engine!.voice.out.disconnect(analyser); } catch {}
    };
  }, [engine]);

  return (
    <canvas ref={canvas} width={600} height={120} aria-label="Microphone waveform"
      style={{ order: 0, flex: "none", width: "100%", height: 100 }} />
  );
}