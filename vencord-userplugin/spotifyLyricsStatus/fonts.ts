// SPDX-License-Identifier: GPL-3.0-or-later
const FONT_RANGES = {
    fullwidth: { upper: 0xff21, lower: 0xff41, digit: 0xff10 },
    mono: { upper: 0x1d670, lower: 0x1d68a, digit: 0x1d7f6 },
    bold: { upper: 0x1d400, lower: 0x1d41a, digit: 0x1d7ce },
    italic: { upper: 0x1d434, lower: 0x1d44e },
    boldItalic: { upper: 0x1d468, lower: 0x1d482 },
    sans: { upper: 0x1d5a0, lower: 0x1d5ba, digit: 0x1d7e2 },
    sansItalic: { upper: 0x1d608, lower: 0x1d622 },
    sansBold: { upper: 0x1d5d4, lower: 0x1d5ee, digit: 0x1d7ec },
    sansBoldItalic: { upper: 0x1d63c, lower: 0x1d656 },
    serifBold: { upper: 0x1d400, lower: 0x1d41a, digit: 0x1d7ce },
    serifItalic: { upper: 0x1d434, lower: 0x1d44e },
    serifBoldItalic: { upper: 0x1d468, lower: 0x1d482 },
    script: { upper: 0x1d49c, lower: 0x1d4b6 },
    scriptBold: { upper: 0x1d4d0, lower: 0x1d4ea },
    fraktur: { upper: 0x1d504, lower: 0x1d51e },
    frakturBold: { upper: 0x1d56c, lower: 0x1d586 },
    doubleStruck: { upper: 0x1d538, lower: 0x1d552, digit: 0x1d7d8 }
} as const;

const FONT_EXCEPTIONS: Partial<Record<keyof typeof FONT_RANGES, Record<string, string>>> = {
    script: {
        B: "\u{212c}", E: "\u{2130}", F: "\u{2131}", H: "\u{210b}", I: "\u{2110}", L: "\u{2112}", M: "\u{2133}", R: "\u{211b}",
        e: "\u{212f}", g: "\u{210a}", o: "\u{2134}"
    },
    fraktur: {
        C: "\u{212d}", H: "\u{210c}", I: "\u{2111}", R: "\u{211c}", Z: "\u{2128}"
    },
    doubleStruck: {
        C: "\u{2102}", H: "\u{210d}", N: "\u{2115}", P: "\u{2119}", Q: "\u{211a}", R: "\u{211d}", Z: "\u{2124}"
    }
};

function styleAlphabet(value: string, style: keyof typeof FONT_RANGES) {
    const ranges = FONT_RANGES[style];
    const exceptions = FONT_EXCEPTIONS[style] ?? {};

    return [...value].map(char => {
        if (exceptions[char]) return exceptions[char];

        const code = char.charCodeAt(0);
        if (code >= 65 && code <= 90) return String.fromCodePoint(ranges.upper + code - 65);
        if (code >= 97 && code <= 122) return String.fromCodePoint(ranges.lower + code - 97);
        if ("digit" in ranges && code >= 48 && code <= 57) return String.fromCodePoint(ranges.digit + code - 48);
        if (style === "fullwidth" && char === " ") return " ";
        return char;
    }).join("");
}

function styleSmallCaps(value: string) {
    const letters: Record<string, string> = {
        a: "\u{1d00}", b: "\u{0299}", c: "\u{1d04}", d: "\u{1d05}", e: "\u{1d07}", f: "\u{a730}", g: "\u{0262}", h: "\u{029c}", i: "\u{026a}", j: "\u{1d0a}",
        k: "\u{1d0b}", l: "\u{029f}", m: "\u{1d0d}", n: "\u{0274}", o: "\u{1d0f}", p: "\u{1d18}", q: "\u{01eb}", r: "\u{0280}", s: "\u{a731}", t: "\u{1d1b}",
        u: "\u{1d1c}", v: "\u{1d20}", w: "\u{1d21}", x: "x", y: "\u{028f}", z: "\u{1d22}"
    };

    return [...value.toLowerCase()].map(char => letters[char] ?? char).join("");
}

function styleLatin(text: string, style: string) {
    switch (style) {
        case "uppercase": return text.toUpperCase();
        case "lowercase": return text.toLowerCase();
        case "title": return text.toLowerCase().replace(/(^|[\s"'(-])(\p{L})/gu, (_, before, char) => before + char.toUpperCase());
        case "wide": return [...text].join(" ");
        case "fullwidth": return styleAlphabet(text, "fullwidth");
        case "mono": return styleAlphabet(text, "mono");
        case "bold": return styleAlphabet(text, "bold");
        case "italic": return styleAlphabet(text, "italic");
        case "boldItalic": return styleAlphabet(text, "boldItalic");
        case "sans": return styleAlphabet(text, "sans");
        case "sansItalic": return styleAlphabet(text, "sansItalic");
        case "sansBold": return styleAlphabet(text, "sansBold");
        case "sansBoldItalic": return styleAlphabet(text, "sansBoldItalic");
        case "serifBold": return styleAlphabet(text, "serifBold");
        case "serifItalic": return styleAlphabet(text, "serifItalic");
        case "serifBoldItalic": return styleAlphabet(text, "serifBoldItalic");
        case "script": return styleAlphabet(text, "script");
        case "scriptBold": return styleAlphabet(text, "scriptBold");
        case "fraktur": return styleAlphabet(text, "fraktur");
        case "frakturBold": return styleAlphabet(text, "frakturBold");
        case "doubleStruck": return styleAlphabet(text, "doubleStruck");
        case "smallCaps": return styleSmallCaps(text);
        case "normal":
        default: return text;
    }
}

const splitter = new Intl.Segmenter("ru", { granularity: "grapheme" });
function graphemes(text: string) {
    return Array.from(splitter.segment(text), part => part.segment);
}

// Mathematical Unicode alphabets do not include Russian. Keep letters searchable
// and use spacing, combining marks or ornaments instead of lookalike Latin words.
const frames: Record<string, [string, string]> = {
    mono: ["〔", "〕"], italic: ["⟨", "⟩"], boldItalic: ["❮", "❯"],
    sans: ["· ", " ·"], sansItalic: ["‹ ", " ›"], sansBold: ["▪ ", " ▪"],
    sansBoldItalic: ["❯ ", " ❮"], serifBold: ["◆ ", " ◆"],
    serifItalic: ["«", "»"], serifBoldItalic: ["◈ ", " ◈"],
    script: ["❧ ", " ☙"], scriptBold: ["❦ ", " ❦"], fraktur: ["† ", " †"],
    frakturBold: ["✦ ", " ✦"]
};

export function applyFontStyle(text: string, style: string) {
    text = text.normalize("NFC");
    if (style === "wide") return graphemes(text).join(" ");
    const latin = styleLatin(text, style);
    if (!/\p{Script=Cyrillic}/u.test(text)) return latin;
    if (style === "smallCaps") return latin.replace(/\p{Script=Cyrillic}/gu, c => c.toUpperCase());
    if (style === "fullwidth") return latin.replace(/(\p{Script=Cyrillic})(?=\p{Script=Cyrillic})/gu, "$1\u2009");
    if (style === "bold" || style === "doubleStruck") {
        const mark = style === "bold" ? "\u0332" : "\u0333";
        return latin.replace(/\p{Script=Cyrillic}/gu, c => c + mark);
    }
    const frame = frames[style];
    if (frame && /bold/i.test(style)) {
        const emphasized = latin.replace(/\p{Script=Cyrillic}/gu, c => c + "\u0332");
        return frame[0] + emphasized + frame[1];
    }
    return frame ? frame[0] + latin + frame[1] : latin;
}

export function shortenToWords(text: string, visibleLimit: number, hardLimit: number) {
    const chars = graphemes(text);
    if (chars.length <= visibleLimit && text.length <= hardLimit) return text;
    const suffix = Math.min(visibleLimit, hardLimit) > 3 ? "..." : "";
    let cut = "";
    for (const char of chars.slice(0, visibleLimit - suffix.length)) {
        if (cut.length + char.length + suffix.length > hardLimit) break;
        cut += char;
    }
    cut = cut.trimEnd();
    const wordCut = cut.replace(/\s+\S*$/, "").trimEnd();
    const shortened = wordCut.length >= cut.length * 0.55 ? wordCut : cut;
    return suffix ? shortened.replace(/[,.!?;:-]+$/, "") + suffix : shortened;
}
