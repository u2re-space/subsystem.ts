import { marked, type MarkedExtension } from "marked";
import markedKatex from "marked-katex-extension";
import renderMathInElement from "katex/dist/contrib/auto-render.mjs";

const MATH_DELIMITER_PATTERN = /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|(?<!\$)\$[^$\n]+\$|\\\([\s\S]*?\\\)/;
const FENCED_CODE_PATTERN = /(^|\n)(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\2(?=\n|$)/g;
const INLINE_CODE_PATTERN = /`[^`\n]+`/g;
const MATRIX_ENV_PATTERN = /\\begin\{((?:p|b|B|v|V)?matrix|smallmatrix)\}([\s\S]*?)\\end\{\1\}/g;

let markedConfigured = false;

function maskCodeSegments(markdown: string): { masked: string; restore: (value: string) => string } {
    const maskedValues: string[] = [];
    const tokenPrefix = "__MD_MASK_";
    const tokenSuffix = "__";

    const mask = (value: string): string =>
        value.replace(FENCED_CODE_PATTERN, (segment) => {
            const token = `${tokenPrefix}${maskedValues.length}${tokenSuffix}`;
            maskedValues.push(segment);
            return token;
        });

    const maskInline = (value: string): string =>
        value.replace(INLINE_CODE_PATTERN, (segment) => {
            const token = `${tokenPrefix}${maskedValues.length}${tokenSuffix}`;
            maskedValues.push(segment);
            return token;
        });

    const masked = maskInline(mask(markdown));

    return {
        masked,
        restore: (value: string): string =>
            value.replace(/__MD_MASK_(\d+)__/g, (_, index) => maskedValues[Number(index)] ?? ""),
    };
}

export function repairLatexMatrixRowBreaks(input: string): string {
    return (input || "").replace(MATRIX_ENV_PATTERN, (_match, envName: string, body: string) => {
        const fixedBody = (body || "").replace(/(^|[^\\])\\\r?\n/g, "$1\\\\\n");
        return `\\begin{${envName}}${fixedBody}\\end{${envName}}`;
    });
}

function repairLatexInMathDelimiters(markdown: string): string {
    const all = new RegExp(MATH_DELIMITER_PATTERN.source, "g");
    return (markdown || "").replace(all, (segment) => repairLatexMatrixRowBreaks(segment));
}

type MathReplacement = { html: string; display: boolean };

let pendingMathReplacements: Map<string, MathReplacement> | null = null;
let mathTokenSeq = 0;

/**
 * Render one math delimiter segment to MathML behind an opaque placeholder token.
 * WHY: marked `breaks: true` rewrites newlines/backslashes inside inline HTML (e.g. TeX
 * `\\` row separators inside `<annotation>`), corrupting matrix source and breaking out of
 * MathML foreign content. Placeholders keep MathML HTML completely out of marked.
 */
function renderMathSegmentPlaceholder(
    segment: string,
    token: string,
    replacements: Map<string, MathReplacement>
): string | null {
    const host = document.createElement("div");
    host.textContent = segment;
    renderMathInElement(host, {
        throwOnError: false,
        nonStandard: true,
        output: "mathml",
        strict: false,
        delimiters: [
            { left: "$$", right: "$$", display: true },
            { left: "\\[", right: "\\]", display: true },
            { left: "$", right: "$", display: false },
            { left: "\\(", right: "\\)", display: false },
        ],
    });
    const mathEl = host.querySelector("math");
    if (!mathEl) return null;
    const display =
        (mathEl.getAttribute("display") || "").toLowerCase() === "block" ||
        Boolean(host.querySelector(".katex-display"));
    const pureMath = mathEl.cloneNode(true) as Element;
    if (display && !pureMath.getAttribute("display")) pureMath.setAttribute("display", "block");
    const html = display
        ? `<div class="math-display">${pureMath.outerHTML}</div>`
        : pureMath.outerHTML;
    replacements.set(token, { html, display });
    return token;
}

function restoreMathPlaceholders(
    html: string,
    replacements: Map<string, MathReplacement> | null
): string {
    if (!replacements?.size) return html;
    let out = String(html ?? "");
    for (const [token, entry] of replacements) {
        if (entry.display) {
            const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const wrapped = new RegExp(`<p>\\s*${escaped}\\s*</p>`, "g");
            if (wrapped.test(out)) out = out.replace(wrapped, entry.html);
            else out = out.replaceAll(token, entry.html);
        } else {
            out = out.replaceAll(token, entry.html);
        }
    }
    return out;
}

function ensureMarkedConfigured(): void {
    if (markedConfigured) return;
    markedConfigured = true;

    // Configure marked with KaTeX extension for HTML output with proper delimiters
    marked?.use?.(
        markedKatex({
            throwOnError: false,
            nonStandard: true,
            output: "mathml",
            strict: false,
        }) as unknown as MarkedExtension,
        {
            hooks: {
                preprocess: (markdown: string): string => {
                    if (!MATH_DELIMITER_PATTERN.test(markdown)) {
                        return markdown;
                    }

                    const { masked, restore } = maskCodeSegments(markdown);
                    const repairedMathMarkdown = repairLatexInMathDelimiters(masked);
                    const replacements = new Map<string, MathReplacement>();
                    const tokenPrefix = `CWMATH${++mathTokenSeq}TOKEN`;
                    let tokenIndex = 0;
                    const tokenPattern = new RegExp(MATH_DELIMITER_PATTERN.source, "g");
                    const processed = repairedMathMarkdown.replace(tokenPattern, (match) => {
                        const token = `${tokenPrefix}${tokenIndex++}END`;
                        return renderMathSegmentPlaceholder(match, token, replacements) ?? match;
                    });
                    pendingMathReplacements = replacements.size ? replacements : null;
                    return restore(processed);
                },
            },
        }
    );
}

export async function markdownToHtml(markdown: string): Promise<string> {
    ensureMarkedConfigured();
    pendingMathReplacements = null;
    const html = (await marked.parse(markdown ?? "", { gfm: true, breaks: true })) as string;
    const replacements = pendingMathReplacements;
    pendingMathReplacements = null;
    return restoreMathPlaceholders(html, replacements);
}

export function htmlToBody(html: string): HTMLElement {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html ?? "", "text/html");
    return doc.body;
}
