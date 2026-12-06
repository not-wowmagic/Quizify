import { defineRule } from "@oxlint/plugins";

/** Tailwind tokens that only exist to add decorative, non-functional styling. */
const DECORATIVE_TOKENS = [
  "bg-gradient",
  "bg-linear",
  "from-purple",
  "via-purple",
  "to-purple",
  "bg-clip-text",
  "drop-shadow",
  "shadow-[0_0_",
  "animate-pulse",
  "backdrop-blur",
  "bg-[linear-gradient",
  "bg-[radial-gradient",
  "bg-[conic-gradient",
] as const;

/** Reject gradient text, purple washes, glows, and ambient animation in class names. */
export const noDecorativeUiPatternsRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow decorative UI class names: purple or large gradients, gradient text, glows, drop shadows, backdrop blur, and ambient pulse animation.",
    },
    messages: {
      decorativeUi:
        "`{{token}}` adds decorative styling the design system forbids. Use the existing paper-and-ink tokens instead.",
    },
  },
  createOnce(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "className") return;
        if (node.value === null) return;

        const source = context.sourceCode.getText(node.value);
        const token = DECORATIVE_TOKENS.find((candidate) => source.includes(candidate));
        if (token === undefined) return;

        context.report({ node, messageId: "decorativeUi", data: { token } });
      },
    };
  },
});
