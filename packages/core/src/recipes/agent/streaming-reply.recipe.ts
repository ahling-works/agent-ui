import { defineRecipe } from '../define.js';

/**
 * Streaming reply — An answer that is still arriving, with the sources it is grounded in.
 */
export const recipe = defineRecipe({
  name: "streaming-reply",
  title: "Streaming reply",
  summary: "An answer that is still arriving, with the sources it is grounded in.",
  group: "agent",
  category: "transcripts",
  uses: [
    "aui-source-chips",
    "aui-stack",
    "aui-streaming-text"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-streaming-text id="reply"></aui-streaming-text>
  <aui-source-chips id="sources"></aui-source-chips>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "2"
      },
      "reply": {
        "label": "Answer",
        "text": "The upgrade guide groups the new components into meeting, board, and filing workflows",
        "state": "streaming"
      },
      "sources": {
        "sources": [
          {
            "id": "doc-1",
            "kind": "document",
            "label": "UPGRADING.md",
            "url": "https://github.com/ahling-works/agent-ui/blob/main/UPGRADING.md"
          }
        ],
        "label": "Read from",
        "state": "ready"
      },
      },
    },
  ],
  states: [
    "ready",
    "streaming"
  ],
  whenToUse: [
    "Use for the live-growing answer itself, while it is still being generated."
  ],
});
