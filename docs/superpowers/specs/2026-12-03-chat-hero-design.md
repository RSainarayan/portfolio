# Chat-style hero (phase 1, scripted) — Design

Date: 2026-12-03 · Approved by the owner ("C", photo instead of Memoji).
Inspired by the *concept* of chat-first AI portfolios (reference studied: a public
portfolio whose source repo has no licence) — **no code, copy, assets or signature
visuals are copied**; this is an original implementation.

## Intent
Make the first screen feel conversational: a recruiter can click a topic (or type a
question) and get a short, chat-style answer built from the site's own data, while the
full portfolio stays one scroll away. Phase 2 (a real AI answering from the CV) is a
separate future decision.

## Approaches
- A. Real AI chat now — needs server hosting, a paid API key, rate limits; hallucination risk. Deferred.
- B. Scripted chat only — free, static, cannot invent anything.
- **C. B now, A later — chosen.**

## Design
1. **New first screen** replaces the depth hero: greeting "Hey, I'm Sainarayan 👋", the
   headline, the owner's cut-out photo centred with soft glow and desktop pointer depth,
   an "Ask me anything…" input with a send button, and topic chips:
   Me · AI work · Experience · Projects · Skills · Contact. A giant faint "Sainarayan"
   watermark behind the lower part (aria-hidden).
2. **Chat panel**: choosing a chip/question appends the question as a user bubble and
   an answer bubble rendered from existing data components/data files
   (profile.about, aiWork, experience, projects, skills, education, contact links).
   No new factual copy. New copy allowed only for question labels and the fallback line.
3. **Free text**: keyword routing to topics (deterministic, no AI). Unmatched →
   "I can answer about my work, projects, skills and how to contact me." + chips.
4. **Honest label** in the panel: "Answers come from my CV — no AI yet."
5. The full portfolio (sidebar layout, sections, ⌘K) remains below.
6. A11y: one h1 (the headline line), chat log is a live region, input labelled, chips are
   buttons; Escape/clear supported; focus management sensible. No-JS: chips are links to
   the matching sections; the input is hidden.
7. Themes: dark + light via tokens. Phone: single column, no overflow, tap targets ≥44px.
8. Privacy/content guards stay green; email still assembled client-side only.

## Non-goals
Real AI, server code, analytics, storing what visitors type (nothing typed leaves the browser).
