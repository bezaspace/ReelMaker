"use client";

import Image from "next/image";
import { useState } from "react";

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: p }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Generation failed");
      } else {
        if (data.imageBase64) {
          setImageBase64(data.imageBase64);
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

  return (
    <div className="min-h-screen p-8 flex flex-col gap-6 items-center">
      <h1 className="text-2xl font-bold">Simple Image Generator</h1>
      <form onSubmit={handleSubmit} className="w-full max-w-2xl flex flex-col gap-3">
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
            }}
            className="px-4 py-2 bg-gray-200 rounded"
          >
            Reset
          </button>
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
          <div className="text-sm text-gray-500">Your image will appear here</div>
        )}
      </div>
    </div>
  );
}
