
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import {
  AudioWaveform,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Scissors,
  Volume2,
  VolumeX,
  Download,
  Upload,
  Undo2,
  Redo2,
  Settings2,
  Music2,
  FolderOpen,
  Trash2,
  Repeat,
  Maximize2,
  CircleHelp,
} from "lucide-react";

export default function Home() {
  const containerRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<WaveSurfer | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const audioUrlRef = useRef<string | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const historyRef = useRef<AudioBuffer[]>([]);

  const [file, setFile] = useState<File | null>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(80);
  const [muted, setMuted] = useState(false);
  const [ready, setReady] = useState(false);
  const [selection, setSelection] = useState({
    start: 0,
    end: 0,
  });
  const [selecting, setSelecting] = useState(false);
  const [message, setMessage] = useState("Ready to create");

  const formatTime = (seconds: number) => {
    if (!Number.isFinite(seconds)) return "00:00";

    const minutes = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);

    return `${String(minutes).padStart(2, "0")}:${String(
      secs
    ).padStart(2, "0")}`;
  };

  const openFile = useCallback(async (selectedFile: File) => {
    if (!selectedFile.type.startsWith("audio/")) {
      setMessage("Please select an audio file");
      return;
    }

    setFile(selectedFile);
    setReady(false);
    setPlaying(false);
    setCurrentTime(0);
    setSelection({ start: 0, end: 0 });

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
    }

    const url = URL.createObjectURL(selectedFile);
    audioUrlRef.current = url;

    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as typeof window & {
          webkitAudioContext?: typeof AudioContext;
        }).webkitAudioContext;

      if (!AudioContextClass) throw new Error("AudioContext unavailable");

      const context = new AudioContextClass();
      const arrayBuffer = await selectedFile.arrayBuffer();
      const decoded = await context.decodeAudioData(arrayBuffer.slice(0));

      audioBufferRef.current = decoded;
      historyRef.current = [];

      await context.close();

      setDuration(decoded.duration);
      setMessage("Audio loaded successfully");
    } catch {
      setMessage("Unable to decode this audio file");
      return;
    }

    if (!containerRef.current) return;

    waveRef.current?.destroy();

    const wavesurfer = WaveSurfer.create({
      container: containerRef.current,
      height: 110,
      waveColor: "#55516f",
      progressColor: "#a78bfa",
      cursorColor: "#ffffff",
      cursorWidth: 2,
      barWidth: 3,
      barGap: 2,
      barRadius: 3,
      normalize: true,
      interact: true,
      dragToSeek: true,
    });

    waveRef.current = wavesurfer;

    wavesurfer.on("ready", () => {
      setReady(true);
      setDuration(wavesurfer.getDuration());
    });

    wavesurfer.on("timeupdate", (time) => {
      setCurrentTime(time);
    });

    wavesurfer.on("play", () => setPlaying(true));
    wavesurfer.on("pause", () => setPlaying(false));
    wavesurfer.on("finish", () => setPlaying(false));

    await wavesurfer.load(url);
  }, []);

  useEffect(() => {
    return () => {
      waveRef.current?.destroy();

      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, []);

  const togglePlay = () => {
    if (!waveRef.current || !ready) return;
    waveRef.current.playPause();
  };

  const seek = (seconds: number) => {
    if (!waveRef.current || !duration) return;

    waveRef.current.setTime(seconds);
  };

  const changeVolume = (value: number) => {
    setVolume(value);
    waveRef.current?.setVolume(muted ? 0 : value / 100);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    waveRef.current?.setVolume(next ? 0 : volume / 100);
  };

  const selectRange = () => {
    if (!duration) return;

    const start = Math.max(0, Math.min(currentTime, duration));
    const end = Math.min(duration, start + 5);

    setSelection({ start, end });
    setSelecting(true);
    setMessage("5 second range selected");
  };

  const exportWav = async (buffer: AudioBuffer) => {
    const channels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const length = buffer.length;

    const output = new ArrayBuffer(44 + length * channels * 2);
    const view = new DataView(output);

    const writeString = (offset: number, text: string) => {
      for (let i = 0; i < text.length; i++) {
        view.setUint8(offset + i, text.charCodeAt(i));
      }
    };

    writeString(0, "RIFF");
    view.setUint32(4, 36 + length * channels * 2, true);
    writeString(8, "WAVE");
    writeString(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    writeString(36, "data");
    view.setUint32(40, length * channels * 2, true);

    const channelData = Array.from(
      { length: channels },
      (_, channel) => buffer.getChannelData(channel)
    );

    let offset = 44;

    for (let i = 0; i < length; i++) {
      for (let channel = 0; channel < channels; channel++) {
        const sample = Math.max(
          -1,
          Math.min(1, channelData[channel][i])
        );

        view.setInt16(
          offset,
          sample < 0 ? sample * 32768 : sample * 32767,
          true
        );

        offset += 2;
      }
    }

    const blob = new Blob([output], { type: "audio/wav" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "wave-studio-export.wav";
    link.click();

    URL.revokeObjectURL(url);
  };

  const cutSelection = async () => {
    const original = audioBufferRef.current;

    if (!original || !selecting) return;

    const { start, end } = selection;

    if (end <= start) return;

    const sampleRate = original.sampleRate;
    const startSample = Math.floor(start * sampleRate);
    const endSample = Math.floor(end * sampleRate);

    if (endSample <= startSample) return;

    const context = new AudioContext();

    try {
      const newLength = original.length - (endSample - startSample);

      if (newLength <= 0) {
        setMessage("Cannot remove the entire audio");
        return;
      }

      const result = context.createBuffer(
        original.numberOfChannels,
        newLength,
        sampleRate
      );

      for (
        let channel = 0;
        channel < original.numberOfChannels;
        channel++
      ) {
        const source = original.getChannelData(channel);
        const target = result.getChannelData(channel);

        target.set(source.subarray(0, startSample), 0);
        target.set(
          source.subarray(endSample),
          startSample
        );
      }

      historyRef.current.push(original);
      audioBufferRef.current = result;

      const offline = new OfflineAudioContext(
        result.numberOfChannels,
        result.length,
        result.sampleRate
      );

      const source = offline.createBufferSource();
      source.buffer = result;
      source.connect(offline.destination);
      source.start();

      const rendered = await offline.startRendering();

      const wavBlob = await new Promise<Blob>((resolve) => {
        const wavBuffer = new ArrayBuffer(
          44 + rendered.length * rendered.numberOfChannels * 2
        );
        const view = new DataView(wavBuffer);

        const write = (position: number, value: string) => {
          for (let i = 0; i < value.length; i++) {
            view.setUint8(position + i, value.charCodeAt(i));
          }
        };

        write(0, "RIFF");
        view.setUint32(4, wavBuffer.byteLength - 8, true);
        write(8, "WAVE");
        write(12, "fmt ");
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, rendered.numberOfChannels, true);
        view.setUint32(24, rendered.sampleRate, true);
        view.setUint32(
          28,
          rendered.sampleRate * rendered.numberOfChannels * 2,
          true
        );
        view.setUint16(32, rendered.numberOfChannels * 2, true);
        view.setUint16(34, 16, true);
        write(36, "data");
        view.setUint32(
          40,
          rendered.length * rendered.numberOfChannels * 2,
          true
        );

        let pos = 44;

        for (let i = 0; i < rendered.length; i++) {
          for (
            let channel = 0;
            channel < rendered.numberOfChannels;
            channel++
          ) {
            const sample = rendered.getChannelData(channel)[i];
            const clamped = Math.max(-1, Math.min(1, sample));

            view.setInt16(
              pos,
              clamped < 0 ? clamped * 32768 : clamped * 32767,
              true
            );

            pos += 2;
          }
        }

        resolve(new Blob([wavBuffer], { type: "audio/wav" }));
      });

      const url = URL.createObjectURL(wavBlob);
      const newFile = new File([wavBlob], "edited-audio.wav", {
        type: "audio/wav",
      });

      setSelecting(false);
      setMessage("Selection removed");

      await openFile(newFile);

      URL.revokeObjectURL(url);
    } finally {
      await context.close();
    }
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    const droppedFile = event.dataTransfer.files[0];

    if (droppedFile) openFile(droppedFile);
  };

  return (
    <main className="min-h-screen bg-[#111116] text-zinc-100">
      <header className="h-16 border-b border-[#292933] flex items-center justify-between px-5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-violet-500/15 flex items-center justify-center">
            <AudioWaveform className="text-violet-400" size={21} />
          </div>

          <div>
            <h1 className="font-bold tracking-widest text-sm">
              AUDIO STUDIO
            </h1>
            <p className="text-[10px] text-zinc-500">
              ONLINE AUDIO EDITOR
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-zinc-400">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          {ready ? "PROJECT READY" : "READY TO CREATE"}
        </div>

        <button
          onClick={() => fileRef.current?.click()}
          className="flex items-center gap-2 bg-violet-500 hover:bg-violet-400 transition px-4 py-2.5 rounded-lg text-sm font-semibold"
        >
          <Upload size={16} />
          Import Audio
        </button>

        <input
          ref={fileRef}
          type="file"
          accept="audio/*"
          hidden
          onChange={(e) => {
            const selected = e.target.files?.[0];
            if (selected) openFile(selected);
            e.target.value = "";
          }}
        />
      </header>

      <div className="max-w-[1500px] mx-auto p-4 md:p-7">
        <div className="flex items-center justify-between mb-7">
          <div>
            <p className="text-xs text-zinc-500 mb-1">
              WORKSPACE / AUDIO EDITOR
            </p>
            <h2 className="text-xl font-semibold">
              {file?.name || "Untitled Project"}
            </h2>
          </div>

          <button
            onClick={() => {
              if (audioBufferRef.current) {
                exportWav(audioBufferRef.current);
              }
            }}
            disabled={!ready}
            className="border border-[#353541] hover:bg-[#252530] rounded-lg px-4 py-2.5 flex items-center gap-2 text-sm transition"
          >
            <Download size={16} />
            Export WAV
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-4">
          <aside className="bg-[#191920] border border-[#292933] rounded-xl p-4 h-fit">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-400 mb-5">
              <FolderOpen size={15} />
              PROJECT
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <FolderOpen size={15} className="text-violet-400" />
                Audio Files
              </div>

              {file ? (
                <div className="ml-3 p-2 rounded-lg bg-violet-500/10 flex items-center gap-2 text-xs text-violet-300 break-all">
                  <Music2 size={15} className="shrink-0" />
                  {file.name}
                </div>
              ) : (
                <p className="ml-7 text-xs text-zinc-600">
                  No files imported
                </p>
              )}
            </div>

            <div className="mt-8 pt-4 border-t border-[#30303a]">
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <Settings2 size={15} />
                PROJECT INFO
              </div>

              <div className="mt-4 space-y-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Duration</span>
                  <span>{formatTime(duration)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Format</span>
                  <span>{file?.name.split(".").pop()?.toUpperCase() || "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Size</span>
                  <span>
                    {file
                      ? `${(file.size / 1024 / 1024).toFixed(2)} MB`
                      : "—"}
                  </span>
                </div>
              </div>
            </div>
          </aside>

          <section className="space-y-4 min-w-0">
            <div className="bg-[#191920] border border-[#292933] rounded-xl p-5">
              <div className="flex justify-between items-center mb-5">
                <div className="flex items-center gap-2">
                  <AudioWaveform size={17} className="text-violet-400" />
                  <span className="text-sm font-semibold">Audio Track 01</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    title="Undo"
                    className="p-2 text-zinc-500 hover:text-white"
                    disabled
                  >
                    <Undo2 size={17} />
                  </button>
                  <button
                    title="Redo"
                    className="p-2 text-zinc-500 hover:text-white"
                    disabled
                  >
                    <Redo2 size={17} />
                  </button>
                  <button
                    title="Remove audio"
                    onClick={() => {
                      waveRef.current?.destroy();
                      waveRef.current = null;
                      audioBufferRef.current = null;
                      setFile(null);
                      setReady(false);
                      setPlaying(false);
                      setDuration(0);
                      setCurrentTime(0);
                      setMessage("Audio removed");
                    }}
                    className="p-2 text-zinc-500 hover:text-red-400"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>

              <div
                className="min-h-[155px] rounded-lg bg-[#14141b] border border-[#292933] flex items-center justify-center p-4"
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
              >
                {file ? (
                  <div ref={containerRef} className="w-full" />
                ) : (
                  <button
                    onClick={() => fileRef.current?.click()}
                    className="w-full min-h-[120px] flex flex-col items-center justify-center gap-3 text-zinc-500 hover:text-violet-300 transition"
                  >
                    <div className="w-12 h-12 rounded-full bg-violet-500/10 flex items-center justify-center">
                      <Upload size={22} className="text-violet-400" />
                    </div>
                    <span className="text-sm">
                      Drop your audio file here
                    </span>
                    <span className="text-xs text-zinc-600">
                      or click to browse MP3, WAV and more
                    </span>
                  </button>
                )}
              </div>

              <div className="flex justify-between mt-3 text-[11px] text-zinc-500 font-mono">
                <span>00:00</span>
                <span>{formatTime(duration / 2)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            <div className="bg-[#191920] border border-[#292933] rounded-xl p-5">
              <div className="flex items-center justify-between mb-5">
                <span className="text-xs font-semibold text-zinc-400">
                  PLAYBACK CONTROLS
                </span>
                <span className="font-mono text-sm text-violet-300">
                  {formatTime(currentTime)} / {formatTime(duration)}
                </span>
              </div>

              <div className="flex items-center justify-center gap-7">
                <button
                  onClick={() => seek(0)}
                  disabled={!ready}
                  className="text-zinc-400 hover:text-white"
                >
                  <SkipBack size={21} />
                </button>

                <button
                  onClick={togglePlay}
                  disabled={!ready}
                  className="w-14 h-14 rounded-full bg-violet-500 hover:bg-violet-400 flex items-center justify-center shadow-lg shadow-violet-500/20 transition"
                >
                  {playing ? (
                    <Pause fill="white" size={23} />
                  ) : (
                    <Play fill="white" size={23} className="ml-1" />
                  )}
                </button>

                <button
                  onClick={() => seek(duration)}
                  disabled={!ready}
                  className="text-zinc-400 hover:text-white"
                >
                  <SkipForward size={21} />
                </button>
              </div>

              <div className="flex items-center gap-3 mt-6">
                <button
                  onClick={toggleMute}
                  className="text-zinc-400"
                >
                  {muted ? (
                    <VolumeX size={18} />
                  ) : (
                    <Volume2 size={18} />
                  )}
                </button>

                <input
                  type="range"
                  min="0"
                  max="100"
                  value={volume}
                  onChange={(e) => changeVolume(Number(e.target.value))}
                  className="flex-1"
                />

                <span className="text-xs text-zinc-500 w-9 text-right">
                  {muted ? 0 : volume}%
                </span>
              </div>
            </div>

            <div className="bg-[#191920] border border-[#292933] rounded-xl p-5">
              <div className="flex items-center gap-2 mb-4">
                <Settings2 size={17} className="text-violet-400" />
                <span className="text-sm font-semibold">
                  Audio Tools
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <button
                  onClick={selectRange}
                  disabled={!ready}
                  className={`rounded-lg border p-4 flex flex-col items-center gap-2 transition ${
                    selecting
                      ? "border-violet-500 bg-violet-500/10"
                      : "border-[#30303a] hover:bg-[#252530]"
                  }`}
                >
                  <Scissors size={20} className="text-violet-400" />
                  <span className="text-xs">Select 5 sec</span>
                </button>

                <button
                  onClick={cutSelection}
                  disabled={!ready || !selecting}
                  className="rounded-lg border border-[#30303a] p-4 flex flex-col items-center gap-2 hover:bg-[#252530] transition"
                >
                  <Trash2 size={20} className="text-red-400" />
                  <span className="text-xs">Cut Selection</span>
                </button>

                <button
                  onClick={() => {
                    const buffer = audioBufferRef.current;
                    if (!buffer) return;

                    const offline = new OfflineAudioContext(
                      buffer.numberOfChannels,
                      buffer.length,
                      buffer.sampleRate
                    );

                    const source = offline.createBufferSource();
                    const gain = offline.createGain();

                    source.buffer = buffer;
                    gain.gain.setValueAtTime(0, 0);
                    gain.gain.linearRampToValueAtTime(1, 1);
                    source.connect(gain);
                    gain.connect(offline.destination);
                    source.start();

                    offline.startRendering().then(async (result) => {
                      audioBufferRef.current = result;
                      const wav = await new Promise<Blob>((resolve) => {
                        const channels = result.numberOfChannels;
                        const bytes = new ArrayBuffer(
                          44 + result.length * channels * 2
                        );
                        const view = new DataView(bytes);
                        const write = (p: number, s: string) => {
                          for (let i = 0; i < s.length; i++) {
                            view.setUint8(p + i, s.charCodeAt(i));
                          }
                        };
                        write(0, "RIFF");
                        view.setUint32(4, bytes.byteLength - 8, true);
                        write(8, "WAVE");
                        write(12, "fmt ");
                        view.setUint32(16, 16, true);
                        view.setUint16(20, 1, true);
                        view.setUint16(22, channels, true);
                        view.setUint32(24, result.sampleRate, true);
                        view.setUint32(28, result.sampleRate * channels * 2, true);
                        view.setUint16(32, channels * 2, true);
                        view.setUint16(34, 16, true);
                        write(36, "data");
                        view.setUint32(40, result.length * channels * 2, true);
                        let offset = 44;
                        for (let i = 0; i < result.length; i++) {
                          for (let c = 0; c < channels; c++) {
                            const s = Math.max(-1, Math.min(1, result.getChannelData(c)[i]));
                            view.setInt16(offset, s < 0 ? s * 32768 : s * 32767, true);
                            offset += 2;
                          }
                        }
                        resolve(new Blob([bytes], { type: "audio/wav" }));
                      });
                      const url = URL.createObjectURL(wav);
                      const link = document.createElement("a");
                      link.href = url;
                      link.download = "wave-studio-fade-in.wav";
                      link.click();
                      URL.revokeObjectURL(url);
                      setMessage("Fade in exported");
                    });
                  }}
                  disabled={!ready}
                  className="rounded-lg border border-[#30303a] p-4 flex flex-col items-center gap-2 hover:bg-[#252530] transition"
                >
                  <AudioWaveform size={20} className="text-emerald-400" />
                  <span className="text-xs">Fade In Export</span>
                </button>

                <button
                  onClick={() => {
                    if (audioBufferRef.current) {
                      exportWav(audioBufferRef.current);
                    }
                  }}
                  disabled={!ready}
                  className="rounded-lg border border-[#30303a] p-4 flex flex-col items-center gap-2 hover:bg-[#252530] transition"
                >
                  <Download size={20} className="text-blue-400" />
                  <span className="text-xs">Export WAV</span>
                </button>
              </div>

              {selecting && (
                <p className="text-xs text-violet-300 mt-4">
                  Selected: {formatTime(selection.start)} –{" "}
                  {formatTime(selection.end)}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-zinc-600 px-1">
              <span>{message}</span>
              <span>Audio Studio v1.0</span>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
