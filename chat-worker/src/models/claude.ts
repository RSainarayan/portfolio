import Anthropic from "@anthropic-ai/sdk";
import { systemPrompt } from "../prompt";
import { toolsFor } from "../tools";
import { FIRST_TOKEN_MS, MAX_CALLS, ModelError, maxOutputTokens, historyPairs, makeSink, type ModelRunner } from "./common";

export const CLAUDE_MODEL = "claude-haiku-5-5";

export interface ClaudeStreamLike extends AsyncIterable<Anthropic.MessageStreamEvent> {
  finalMessage(): Promise<Anthropic.Message>;
}
export interface ClaudeClientLike {
  messages: { stream(body: Anthropic.MessageStreamParams, options?: { signal?: AbortSignal }): ClaudeStreamLike };
}

/** `maxRetries: 0` so a failing primary falls back quickly instead of retrying. */
export function createClaudeClient(apiKey: string): ClaudeClientLike {
  return new Anthropic({ apiKey, maxRetries: 0 });
}

const FALLBACK_TYPES = new Set(["rate_limit_error", "overloaded_error", "billing_error", "permission_error", "api_error"]);

/**
 * Maps an SDK error to a ModelError. Never inspects messages.
 * Switch to Gemini: 429 (incl. the monthly spend cap), 402, 403, >=500, connection errors,
 * and mid-stream errors (status 200/unset) by `.type`. 400/401 and anything else: plain error.
 */
export function classifyClaudeError(e: unknown): ModelError {
  if (e instanceof ModelError) return e;
  if (e instanceof Anthropic.APIConnectionError) return new ModelError("upstream", true); // before APIError: it is a subclass
  if (e instanceof Anthropic.APIError) {
    const s = e.status;
    if (s === 429 || s === 402 || s === 403 || (typeof s === "number" && s >= 500)) return new ModelError("upstream", true);
    if ((s === undefined || s === 200) && e.type && FALLBACK_TYPES.has(e.type)) return new ModelError("upstream", true);
  }
  return new ModelError("upstream", false);
}

const claudeTools = (fit: boolean): Anthropic.Tool[] => toolsFor(fit).map((t) => ({
  name: t.name,
  description: t.description,
  input_schema: t.schema as Anthropic.Tool.InputSchema,
  strict: true,
}));

export function claudeRunner(client: ClaudeClientLike): ModelRunner {
  return {
    async run(req, passages, emit, signal) {
      const sink = makeSink(emit, passages, CLAUDE_MODEL);
      const system = systemPrompt(passages, req.attachment);
      const tools = claudeTools(!!req.attachment);
      const messages: Anthropic.MessageParam[] = historyPairs(req).map((m) => ({ role: m.role, content: m.text }));

      for (let call = 0; call < MAX_CALLS; call++) {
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

        let final: Anthropic.Message;
        try {
          // No `thinking` (Haiku 5.5 thinks adaptively by default), no sampling params, no `fallbacks`.
          const stream = client.messages.stream(
            {
              model: CLAUDE_MODEL,
              max_tokens: maxOutputTokens(req),
              output_config: { effort: "low" },
              system,
              messages,
              tools,
              tool_choice: { type: "auto" },
            },
            { signal: ctl.signal },
          );
          for await (const ev of stream) {
            if (!gotFirst && ev.type === "content_block_start") {
              gotFirst = true;
              clearTimeout(timer);
            }
            if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") sink.text(ev.delta.text);
          }
          final = await stream.finalMessage();
        } catch (e) {
          if (timedOut && !gotFirst) throw new ModelError("upstream", true);
          throw classifyClaudeError(e);
        } finally {
          clearTimeout(timer);
          signal.removeEventListener("abort", onAbort);
        }

        sink.addTokens(final.usage.input_tokens, final.usage.output_tokens);
        if (final.stop_reason === "refusal") throw new ModelError("refusal", false);
        // "max_tokens" is a normal end: the text so far is the answer.

        const toolUses = final.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
        for (const b of toolUses) sink.tool(b.name, b.input);
        if (sink.hasText || toolUses.length === 0 || call === MAX_CALLS - 1) break;

        // Tools-only reply: one follow-up with synthetic ok results. History is sent back unchanged
        // (thinking blocks included); editing it would invalidate them.
        messages.push(
          { role: "assistant", content: final.content as Anthropic.ContentBlockParam[] },
          { role: "user", content: toolUses.map((b) => ({ type: "tool_result" as const, tool_use_id: b.id, content: "ok" })) },
        );
      }
      // No text at the end (tools only twice, empty content, thinking used every token): not a success.
      if (!sink.hasText) throw new ModelError("upstream", true);
      sink.finish();
    },
  };
}
