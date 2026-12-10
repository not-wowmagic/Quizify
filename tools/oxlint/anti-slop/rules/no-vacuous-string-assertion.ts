import { defineRule } from "@oxlint/plugins";

import type { ESTree } from "@oxlint/plugins";

const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/u;
const SINGLE_ALNUM = /^[A-Za-z0-9]$/u;

function isToContain(callee: ESTree.CallExpression["callee"]): boolean {
  if (callee.type !== "MemberExpression" || callee.computed) return false;
  return callee.property.type === "Identifier" && callee.property.name === "toContain";
}

function singleCharacterArgument(argument: ESTree.Expression | undefined): boolean {
  if (argument === undefined || argument.type !== "Literal") return false;
  return typeof argument.value === "string" && SINGLE_ALNUM.test(argument.value);
}

/**
 * Reject `expect(value).toContain('5')` style assertions: a single digit or
 * letter also occurs in class names, percentages, and formatting, so the test
 * passes for the wrong reason. Assert the full value or a distinctive string.
 */
export const noVacuousStringAssertionRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow single-character toContain assertions in tests; they match incidental formatting instead of the asserted value.",
    },
    messages: {
      vacuousContain:
        "`toContain('{{character}}')` can match incidental text. Assert the exact value or a distinctive substring.",
    },
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        if (!TEST_FILE.test(context.filename ?? "")) return;
        if (!isToContain(node.callee)) return;
        const argument = node.arguments[0];
        if (!singleCharacterArgument(argument) || argument.type !== "Literal") return;
        context.report({
          node,
          messageId: "vacuousContain",
          data: { character: String(argument.value) },
        });
      },
    };
  },
});
