import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { GoogleGenAI } from '@google/genai';

// Server-side API route to call Gemini/GenAI image generation using the official SDK
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    }

    const apiKey = process.env.GENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'Server API key not configured' }, { status: 500 });
    }

    // Initialize SDK client. The constructor options are assumed to accept an apiKey.
    // If your version of the SDK uses application default credentials, you can omit the apiKey here.
    const client = new GoogleGenAI({ apiKey });

    // Call the image-generation model as shown in GeminiDocs
    const response = await client.models.generateContent({
      model: 'gemini-2.5-flash-image-preview',
      contents: prompt,
    });

    // Parse SDK response for inline image data (base64)
    let imageBase64: string | null = null;
    try {
      const candidates = response.candidates || [];
      if (candidates.length > 0) {
        const parts = candidates[0].content?.parts || [];
        for (const part of parts) {
          if (part.inlineData && part.inlineData.data) {
            imageBase64 = part.inlineData.data;
            break;
          }
        }
      }
    } catch (e) {
      // fallthrough to error handling below
    }

    if (!imageBase64) {
      return NextResponse.json({ error: 'No image returned from model' }, { status: 502 });
    }

    return NextResponse.json({ imageBase64 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || String(err) }, { status: 500 });
  }
}
