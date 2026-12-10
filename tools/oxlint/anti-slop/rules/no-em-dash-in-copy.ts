import { defineRule } from "@oxlint/plugins";

import type { ESTree } from "@oxlint/plugins";

const EM_DASH = "\u2014";

function isTestFile(filename: string): boolean {
  return /(^|[\\/])test[\\/]/u.test(filename);
}

/** Reject em dashes in user-visible copy while leaving comments and tests alone. */
export const noEmDashInCopyRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow the em dash character in string literals, template text, and JSX text; comments and test files are excluded.",
    },
    messages: {
      emDash:
        "Replace the em dash with a colon, comma, period, or hyphen. User-visible copy must not contain em dashes.",
    },
  },
  createOnce(context) {
    const report = (node: ESTree.Node) => {
      if (isTestFile(context.filename)) return;
      context.report({ node, messageId: "emDash" });
    };

    return {
      Literal(node) {
        if (typeof node.value === "string" && node.value.includes(EM_DASH)) report(node);
      },
      JSXText(node) {
        if (node.value.includes(EM_DASH)) report(node);
      },
      TemplateElement(node) {
        const text = node.value.cooked ?? node.value.raw;
        if (text.includes(EM_DASH)) report(node);
      },
    };
  },
});
