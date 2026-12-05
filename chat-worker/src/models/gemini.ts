import {
  FinishReason,
  FunctionCallingConfigMode,
  GoogleGenAI,
  type Content,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Part,
} from "@google/genai";
import { systemPrompt } from "../prompt";
import { toolsFor } from "../tools";
import {
  FIRST_TOKEN_MS,
  MAX_CALLS,
  ModelError,
  maxOutputTokens,
  historyPairs,
  makeSink,
  type ModelRunner,
} from "./common";

// Source: ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite (Stable, function calling supported), checked 2026-12-03
export const GEMINI_MODEL = "gemini-3.5-flash-lite";

export interface GeminiClientLike {
  models: {
    generateContentStream(
      params: GenerateContentParameters,
    ): Promise<AsyncIterable<GenerateContentResponse>>;
  };
}

export function createGeminiClient(apiKey: string): GeminiClientLike {
  return new GoogleGenAI({ apiKey });
}

const BLOCKED = new Set<string>([
  FinishReason.SAFETY,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
  FinishReason.RECITATION,
]);

const declarationsFor = (fit: boolean) => toolsFor(fit).map((t) => ({
  name: t.name,
  description: t.description,
  parametersJsonSchema: t.schema,
}));

/** Gemini is the last resort: every failure is a plain error (the site then shows the scripted answer). */
export function geminiRunner(client: GeminiClientLike): ModelRunner {
  return {
    async run(req, passages, emit, signal) {
      const sink = makeSink(emit, passages, GEMINI_MODEL);
      const functionDeclarations = declarationsFor(!!req.attachment);
      const contents: Content[] = historyPairs(req).map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.text }],
      }));

      try {
        for (let call = 0; call < MAX_CALLS; call++) {
          // Same 8 s first-token timeout as Claude; Gemini is the last model, so it is a plain error.
          const ctl = new AbortController();
          const onAbort = () => ctl.abort();
          if (signal.aborted) ctl.abort();
          signal.addEventListener("abort", onAbort);
          let timedOut = false;
          let gotFirst = false;
          const timer = setTimeout(() => {
            timedOut = true;
            ctl.abort();
          }, FIRST_TOKEN_MS);
          const modelParts: Part[] = [];
          const calls: { name: string; args: unknown }[] = [];
          let usage = { in: 0, out: 0 };
          let blocked = false;
          try {
            const stream = await client.models.generateContentStream({
              model: GEMINI_MODEL,
              contents,
              config: {
                systemInstruction: systemPrompt(passages, req.attachment),
                tools: [{ functionDeclarations }],
                toolConfig: {
                  functionCallingConfig: {
                    mode: FunctionCallingConfigMode.AUTO,
                  },
                },
                maxOutputTokens: maxOutputTokens(req),
                abortSignal: ctl.signal,
              },
            });
            for await (const chunk of stream) {
              if (!gotFirst) {
                gotFirst = true;
                clearTimeout(timer);
              }
              if (chunk.promptFeedback?.blockReason) blocked = true;
              const cand = chunk.candidates?.[0];
              if (cand?.finishReason && BLOCKED.has(cand.finishReason))
                blocked = true;
              for (const part of cand?.content?.parts ?? []) {
                modelParts.push(part);
                if (part.thought) continue;
                if (part.text) sink.text(part.text);
                if (part.functionCall?.name)
                  calls.push({
                    name: part.functionCall.name,
                    args: part.functionCall.args ?? {},
                  });
              }
              if (chunk.usageMetadata)
                usage = {
                  in: chunk.usageMetadata.promptTokenCount ?? usage.in,
                  // thinking tokens are billed as output
                  out:
                    (chunk.usageMetadata.candidatesTokenCount ?? 0) +
                      (chunk.usageMetadata.thoughtsTokenCount ?? 0) ||
                    usage.out,
                };
            }
          } catch (e) {
            if (timedOut && !gotFirst) throw new ModelError("upstream", false);
            throw e;
          } finally {
            clearTimeout(timer);
            signal.removeEventListener("abort", onAbort);
          }
          sink.addTokens(usage.in, usage.out);
          if (blocked) throw new ModelError("refusal", false);
          for (const c of calls) sink.tool(c.name, c.args);
          if (sink.hasText || calls.length === 0 || call === MAX_CALLS - 1)
            break;

          // Tools-only reply: one follow-up with synthetic ok results; the model parts are kept as received.
          contents.push(
            { role: "model", parts: modelParts },
            {
              role: "user",
              parts: calls.map((c) => ({
                functionResponse: { name: c.name, response: { result: "ok" } },
              })),
            },
          );
        }
      } catch (e) {
        throw e instanceof ModelError ? e : new ModelError("upstream", false);
      }
      // Empty or malformed (e.g. MALFORMED_FUNCTION_CALL): not a success.
      if (!sink.hasText) throw new ModelError("upstream", true);
      sink.finish();
    },
  };
}
