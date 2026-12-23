import type { Content } from "@google/genai";
import { ChatRequestSchema } from "@/lib/schema";
import {
  GEMINI_MODEL,
  formatGeminiError,
  formatReportAsContext,
  getGeminiClient,
} from "@/lib/gemini";
import { createOptionsResponse, jsonWithCors } from "@/lib/cors";

export async function OPTIONS(request: Request) {
  return createOptionsResponse(request);
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = ChatRequestSchema.safeParse(body);

    if (!parsed.success) {
      return jsonWithCors(
        request,
        { error: "Invalid chat request payload." },
        { status: 400 }
      );
    }

    const { report, transcriptContext, messages } = parsed.data;
    const ai = getGeminiClient();

    const structuredSummary = formatReportAsContext(report);
    const trimmedTranscript = transcriptContext.slice(0, 35000);

    const systemInstruction = `You are NoteStream AI's follow-up Q&A assistant.
Answer the user's question strictly grounded in the structured meeting/video notes and transcript context below.

Rules:
- Cite timestamps (e.g. [04:15]), owners, or specific decisions when available.
- If the answer is not present in the notes or transcript context, explicitly state that it was not mentioned in the analyzed recording/video rather than guessing or fabricating details.
- Keep responses concise, structured, and directly helpful.

=== STRUCTURED NOTES ===
${structuredSummary}

=== TRANSCRIPT / SOURCE CONTEXT ===
${trimmedTranscript || "No raw transcript available beyond the structured notes above."}`;

    const contents: Content[] = messages.map((msg) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    }));

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents,
      config: {
        systemInstruction,
        temperature: 0.3,
      },
    });

    const reply = response.text?.trim();
    if (!reply) {
      throw new Error("The AI model returned an empty reply.");
    }

    return jsonWithCors(request, { reply });
  } catch (error) {
    const message = formatGeminiError(error, "Failed to generate chat response.");
    return jsonWithCors(request, { error: message }, { status: 500 });
  }
}
