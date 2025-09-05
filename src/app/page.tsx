"use client";

import Image from "next/image";
import { useState } from "react";

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generateGrid, setGenerateGrid] = useState(true);
  const [recording, setRecording] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [tiles, setTiles] = useState<string[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setImageBase64(null);
    const p = prompt.trim();
    if (!p) {
      setError("Please enter a prompt");
      return;
    }
    setLoading(true);
    try {
      // If user requested a grid, augment the prompt to ask Gemini to produce
      // a 3x3 grid image (single square PNG containing 9 tiles with no separation).
      const finalPrompt = generateGrid
        ? `${p}\n\nInstruction: Create a single square PNG that is exactly a 3x3 grid (3 columns x 3 rows). Each cell should contain a distinct image, with no separation between them. Do not add any numbers or text to the images. Make the overall image high-resolution and square so it can be cleanly cropped into nine equal tiles.`
        : p;

      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: finalPrompt }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Generation failed");
      } else {
        if (data.imageBase64) {
          setImageBase64(data.imageBase64);
          // reset previous outputs
          setVideoUrl(null);
          setTiles(null);
        } else {
          setError(data?.error || "No image returned");
        }
      }
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  // Helper sleep
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // Create tiles from a base64 image and return array of dataURLs (row-major)
  async function createTilesFromBase64(base64: string) {
    return new Promise<string[]>(async (resolve, reject) => {
      try {
        const img = document.createElement("img");
        img.crossOrigin = "anonymous" as any;
        img.src = `data:image/png;base64,${base64}`;
        await new Promise((r, rej) => {
          img.onload = () => r(true);
          img.onerror = (e: any) => rej(e);
        });

        // Optionally downscale if image is huge
        const maxDim = 2048;
        let w = img.width;
        let h = img.height;
        let scale = 1;
        if (Math.max(w, h) > maxDim) {
          scale = maxDim / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }

        const tmp = document.createElement("canvas");
        tmp.width = w;
        tmp.height = h;
        const tctx = tmp.getContext("2d");
        if (!tctx) throw new Error("Canvas not supported");
        tctx.drawImage(img, 0, 0, w, h);

        const tileW = Math.floor(w / 3);
        const tileH = Math.floor(h / 3);
        const results: string[] = [];
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            const canvas = document.createElement("canvas");
            canvas.width = tileW;
            canvas.height = tileH;
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("Canvas not supported");
            ctx.drawImage(
              tmp,
              c * tileW,
              r * tileH,
              tileW,
              tileH,
              0,
              0,
              tileW,
              tileH,
            );
            const dataUrl = canvas.toDataURL("image/png");
            results.push(dataUrl);
          }
        }
        resolve(results);
      } catch (err) {
        reject(err);
      }
    });
  }

  // Record a WebM by drawing each tile for 5 seconds sequentially (total 45s)
  async function recordReel(tilesDataUrls: string[]) {
    if (!tilesDataUrls || tilesDataUrls.length !== 9) {
      throw new Error("Expected 9 tiles to record a reel");
    }
    setRecording(true);
    setStatus("Preparing tiles...");
    // Load all tile images
    const images: HTMLImageElement[] = [];
    for (const url of tilesDataUrls) {
      const im = document.createElement("img");
      im.src = url;
      await new Promise((r, rej) => {
        im.onload = () => r(true);
        im.onerror = (e: any) => rej(e);
      });
      images.push(im as HTMLImageElement);
    }

    // Use tile dimensions for recording canvas
    const recW = images[0].width;
    const recH = images[0].height;
    const canvas = document.createElement("canvas");
    canvas.width = recW;
    canvas.height = recH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas not supported");

    // Capture stream and start MediaRecorder
    const stream = (canvas as any).captureStream
      ? (canvas as any).captureStream(30)
      : null;
    if (!stream) {
      setRecording(false);
      setStatus(null);
      throw new Error("Browser does not support canvas.captureStream()");
    }

    const chunks: BlobPart[] = [];
    const options: any = { mimeType: "video/webm;codecs=vp9" };
    let recorder: any;
    try {
      recorder = new (window as any).MediaRecorder(stream, options);
    } catch (e) {
      // fallback to default
      recorder = new (window as any).MediaRecorder(stream);
    }

    recorder.ondataavailable = (ev: any) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const stopped = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: "video/webm" });
        resolve(blob);
      };
    });

    recorder.start();
    setStatus("Recording... this will take ~45s");

    // Draw each tile for 5 seconds
    try {
      for (let i = 0; i < images.length; i++) {
        ctx.clearRect(0, 0, recW, recH);
        ctx.drawImage(images[i], 0, 0, recW, recH);
        // ensure the frame is rendered
        await sleep(100);
        // wait for 5s while recording the current frame
        await sleep(5000);
        setStatus(`Recorded ${i + 1}/9`);
      }
    } catch (err) {
      recorder.stop();
      setRecording(false);
      setStatus(null);
      throw err;
    }

    recorder.stop();
    const blob = await stopped;
    const url = URL.createObjectURL(blob);
    setVideoUrl(url);
    setRecording(false);
    setStatus("Recording complete");
    return url;
  }

  async function handleCreateReel() {
    setError(null);
    setStatus(null);
    setVideoUrl(null);
    try {
      if (!imageBase64)
        throw new Error("No generated image to create a reel from");
      setStatus("Slicing image into tiles...");
      const t = await createTilesFromBase64(imageBase64);
      setTiles(t);
      // Do not start recording immediately — allow user to preview the horizontal
      // sequence and then explicitly start the recording.
      setStatus("Preview ready — click 'Start Recording' to record the reel");
    } catch (err: any) {
      setError(err?.message || String(err));
      setStatus(null);
    }
  }

  // Start recording from already-prepared tiles
  async function handleStartRecording() {
    setError(null);
    if (!tiles) {
      setError("No tiles available to record");
      return;
    }
    try {
      setStatus("Starting recording...");
      await recordReel(tiles);
    } catch (err: any) {
      setError(err?.message || String(err));
      setStatus(null);
    }
  }

  return (
    <div className="min-h-screen p-8 flex flex-col gap-6 items-center">
      <h1 className="text-2xl font-bold">Simple Image Generator</h1>
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl flex flex-col gap-3"
      >
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describe the image you want..."
          className="w-full h-32 p-3 border rounded"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 bg-blue-600 text-white rounded disabled:opacity-60"
          >
            {loading ? "Generating..." : "Generate"}
          </button>
          <button
            type="button"
            onClick={() => {
              setPrompt("");
              setImageBase64(null);
              setError(null);
              setVideoUrl(null);
              setTiles(null);
            }}
            className="px-4 py-2 bg-gray-200 rounded"
          >
            Reset
          </button>
          <label className="flex items-center gap-2 ml-2 text-sm">
            <input
              type="checkbox"
              checked={generateGrid}
              onChange={(e) => setGenerateGrid(e.target.checked)}
            />
            Generate as 3×3 grid
          </label>
        </div>
        {error && <div className="text-red-600">{error}</div>}
      </form>

      <div className="w-full max-w-2xl">
        {imageBase64 ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt="Generated"
            src={`data:image/png;base64,${imageBase64}`}
            className="w-full rounded border"
          />
        ) : (
          <div className="text-sm text-gray-500">
            Your image will appear here
          </div>
        )}
      </div>

      {imageBase64 && (
        <div className="w-full max-w-2xl flex flex-col gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCreateReel}
              disabled={recording}
              className="px-4 py-2 bg-green-600 text-white rounded disabled:opacity-60"
            >
              {recording ? "Recording..." : "Create Reel"}
            </button>
            <button
              type="button"
              onClick={handleStartRecording}
              disabled={recording || !tiles}
              className="px-4 py-2 bg-indigo-600 text-white rounded disabled:opacity-60"
            >
              {recording ? "Recording..." : "Start Recording"}
            </button>
            {status && (
              <div className="text-sm text-gray-400 self-center">{status}</div>
            )}
          </div>

          {error && <div className="text-red-600">{error}</div>}

          {tiles && (
            <div className="mt-2">
              <div className="flex gap-2 overflow-x-auto py-2">
                {tiles.map((t, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <div key={i} className="flex-shrink-0 w-40 h-40 border rounded overflow-hidden bg-white">
                    <img src={t} alt={`tile-${i}`} className="w-full h-full object-cover" />
                  </div>
                ))}
              </div>
              <div className="text-xs text-gray-500 mt-1">Preview: left-to-right order of the reel (tile 0 → tile 8)</div>
            </div>
          )}

          {videoUrl && (
            <div className="flex flex-col gap-2 mt-3">
              <video
                src={videoUrl}
                controls
                className="w-full rounded border"
              />
              <a
                href={videoUrl}
                download={`reel.webm`}
                className="text-sm text-blue-500"
              >
                Download reel
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
