// Stylesheets take colours, type, radii, shadows and spacing from the tokens in
// apps/web/src/tokens.css, the only file allowed raw values. See docs/operations/03_guardrails.md.

export default {
  // stylelint-disable comments do nothing: an exception is a change to this file.
  ignoreDisables: true,
  plugins: ["stylelint-declaration-strict-value"],
  ignoreFiles: ["**/node_modules/**", "**/dist/**", "**/release/**", "coverage/**"],
  rules: {
    "scale-unlimited/declaration-strict-value": [
      [
        "/color$/",
        "fill",
        "stroke",
        "font",
        "font-size",
        "border-radius",
        "box-shadow",
        "/^(margin|padding)(-|$)/",
        "/gap$/",
      ],
      {
        ignoreValues: [
          "0",
          "auto",
          "none",
          "inherit",
          "initial",
          "unset",
          "transparent",
          "currentColor",
        ],
        // rgb(), oklch() and calc() are raw values too; tokens.css composes them.
        ignoreFunctions: false,
        // `border: 1px solid #333` is checked as its border-color, `padding: 0 4px` as each side.
        expandShorthand: true,
        disableFix: true,
        message:
          'Use a token from apps/web/src/tokens.css for "${property}", not "${value}". Raw values live only there.',
      },
    ],
  },
  overrides: [
    {
      files: ["apps/web/src/tokens.css"],
      rules: { "scale-unlimited/declaration-strict-value": null },
    },
  ],
};
