/** Convert cellinfo layer masks to and from horizontal BMP sprite sheets. */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CELLINFO = path.resolve(HERE, "../../public/json/design/cellinfo");
const OUTPUT = path.join(HERE, "output");

const COLORS = {
    " ": "#000000",
    "1": "#78ff69",
    "2": "#63d9ff",
    "3": "#df0000",
};


function normalizeHex(hex) {
    const clean = hex.trim().replace(/^#/, "").toLowerCase();
    if (!/^[0-9a-f]{6}$/.test(clean)) {
        throw new Error(`Invalid hex color: ${hex}`);
    }
    return `#${clean}`;
}

function hexToRgb(hex) {
    const clean = normalizeHex(hex).slice(1);
    return [
        Number.parseInt(clean.slice(0, 2), 16),
        Number.parseInt(clean.slice(2, 4), 16),
        Number.parseInt(clean.slice(4, 6), 16),
    ];
}

function rgbToHex(r, g, b) {
    return (
        "#" +
        [r, g, b]
            .map((n) => n.toString(16).padStart(2, "0"))
            .join("")
            .toLowerCase()
    );
}

const CELLS = Object.fromEntries(
    Object.entries(COLORS).map(([cell, hex]) => [normalizeHex(hex), cell])
);


// Allow small shade variations from image editors in 8-bit palettes.
function matchPaletteColor(hex) {
    if (CELLS[hex] !== undefined) return hex;
    const rgb = hexToRgb(hex);
    return Object.values(COLORS).find((color) =>
        hexToRgb(color).every((channel, i) => Math.abs(channel - rgb[i]) <= 35)
    ) ?? hex;
}

/** Encode a flat top-down RGB buffer into a 24-bit uncompressed BMP Buffer. */
function encodeBmp(width, height, rgbData) {
    const rowStride = Math.ceil((width * 3) / 4) * 4;
    const pixelArraySize = rowStride * height;
    const fileSize = 54 + pixelArraySize;
    const buf = Buffer.alloc(fileSize);

    // BMP File Header (14 bytes)
    buf.write("BM", 0);
    buf.writeUInt32LE(fileSize, 2);
    buf.writeUInt32LE(54, 10);

    // DIB Header - BITMAPINFOHEADER (40 bytes)
    buf.writeUInt32LE(40, 14);
    buf.writeInt32LE(width, 18);
    buf.writeInt32LE(height, 22);
    buf.writeUInt16LE(1, 26);
    buf.writeUInt16LE(24, 28);
    buf.writeUInt32LE(0, 30);
    buf.writeUInt32LE(pixelArraySize, 34);

    // Pixel data (BGR order, bottom-up)
    for (let y = 0; y < height; y++) {
        const srcY = height - 1 - y;
        const dstRow = 54 + y * rowStride;
        for (let x = 0; x < width; x++) {
            const srcIdx = (srcY * width + x) * 3;
            const dstIdx = dstRow + x * 3;
            buf[dstIdx] = rgbData[srcIdx + 2]; // B
            buf[dstIdx + 1] = rgbData[srcIdx + 1]; // G
            buf[dstIdx + 2] = rgbData[srcIdx]; // R
        }
    }
    return buf;
}

/** Decode an uncompressed 4-bit or 8-bit indexed or 24-bit RGB BMP Buffer into { width, height, getHex(x, y) }. */
function decodeBmp(buf) {
    if (buf.toString("ascii", 0, 2) !== "BM") {
        throw new Error("Not a valid BMP file");
    }
    const dataOffset = buf.readUInt32LE(10);
    const width = buf.readInt32LE(18);
    const rawHeight = buf.readInt32LE(22);
    const topDown = rawHeight < 0;
    const height = Math.abs(rawHeight);
    const bpp = buf.readUInt16LE(28);
    const compression = buf.readUInt32LE(30);

    if (![4, 8, 24].includes(bpp) || compression !== 0) {
        throw new Error(`Unsupported BMP format (${bpp}bpp, compression ${compression})`);
    }

    const rowStride = Math.ceil((width * bpp) / 32) * 4;
    if (dataOffset + rowStride * height > buf.length) {
        throw new Error("Truncated BMP pixel data");
    }

    const palette = [];
    if (bpp !== 24) {
        const start = 14 + buf.readUInt32LE(14);
        const maxColors = 1 << bpp;
        const count = buf.readUInt32LE(46) || maxColors;
        if (start < 54 || count > maxColors || start + count * 4 > dataOffset) {
            throw new Error("Invalid indexed BMP palette");
        }
        for (let i = start; i < start + count * 4; i += 4) {
            const hex = rgbToHex(buf[i + 2], buf[i + 1], buf[i]);
            palette.push(bpp === 8 ? matchPaletteColor(hex) : hex);
        }
    }

    return {
        width,
        height,
        getHex(x, y) {
            const srcY = topDown ? y : height - 1 - y;
            const row = dataOffset + srcY * rowStride;
            if (bpp !== 24) {
                let index;
                if (bpp === 8) {
                    index = buf[row + x];
                } else {
                    // The left pixel occupies the high nibble of each byte.
                    const packed = buf[row + Math.floor(x / 2)];
                    index = x % 2 === 0 ? packed >> 4 : packed & 0x0f;
                }
                if (index >= palette.length) throw new Error(`Invalid BMP palette index ${index}`);
                return palette[index];
            }
            const idx = row + x * 3;
            return rgbToHex(buf[idx + 2], buf[idx + 1], buf[idx]);
        },
    };
}

/** Find the ending index of a JSON array starting at `start`, mirroring json.raw_decode. */
function findJsonArrayEnd(text, start) {
    let i = start;
    while (i < text.length && /\s/.test(text[i])) i++;
    if (text[i] !== "[") throw new Error("Expected JSON array for layers");

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (; i < text.length; i++) {
        const ch = text[i];
        if (inString) {
            if (escaped) escaped = false;
            else if (ch === "\\") escaped = true;
            else if (ch === '"') inString = false;
        } else if (ch === '"') {
            inString = true;
        } else if (ch === "[") {
            depth++;
        } else if (ch === "]") {
            depth--;
            if (depth === 0) return i + 1;
        }
    }
    throw new Error("Unterminated JSON array for layers");
}

function exportBmps(source = CELLINFO, output = OUTPUT) {
    fs.mkdirSync(output, { recursive: true });
    const files = fs
        .readdirSync(source)
        .filter((f) => f.endsWith(".json"))
        .sort();

    for (const file of files) {
        const filePath = path.join(source, file);
        const ship = JSON.parse(fs.readFileSync(filePath, "utf8"));
        const { w, h, layers } = ship;
        const sheetWidth = w * layers.length;
        const rgbData = Buffer.alloc(sheetWidth * h * 3);

        layers.forEach((layer, i) => {
            if (layer.length !== h || layer.some((row) => row.length !== w)) {
                throw new Error(`${filePath}: invalid dimensions in layer ${i}`);
            }
            for (let y = 0; y < h; y++) {
                const row = layer[y];
                for (let x = 0; x < w; x++) {
                    const hex = COLORS[row[x]];
                    if (!hex) {
                        throw new Error(`${filePath}: unknown cell '${row[x]}' at layer ${i} (${x}, ${y})`);
                    }
                    const [r, g, b] = hexToRgb(hex);
                    const idx = (y * sheetWidth + (i * w + x)) * 3;
                    rgbData[idx] = r;
                    rgbData[idx + 1] = g;
                    rgbData[idx + 2] = b;
                }
            }
        });

        const outName = `${path.basename(file, ".json")}.bmp`;
        fs.writeFileSync(path.join(output, outName), encodeBmp(sheetWidth, h, rgbData));
    }
}

function importBmps(source = OUTPUT, target = CELLINFO) {
    /** Validate all sheets before replacing layers in matching JSON files. */
    const changes = new Map();
    const files = fs
        .readdirSync(source)
        .filter((f) => f.endsWith(".bmp"))
        .sort();

    for (const file of files) {
        const bmpPath = path.join(source, file);
        const dest = path.join(target, `${path.basename(file, ".bmp")}.json`);
        const text = fs.readFileSync(dest, "utf8");
        const ship = JSON.parse(text);
        const { w, h } = ship;
        const count = ship.layers.length;

        const sheet = decodeBmp(fs.readFileSync(bmpPath));
        if (sheet.width !== w * count || sheet.height !== h) {
            throw new Error(`${bmpPath}: expected ${w * count} x ${h} pixels`);
        }

        const layers = [];
        for (let i = 0; i < count; i++) {
            const rows = [];
            for (let y = 0; y < h; y++) {
                let row = "";
                for (let x = i * w; x < (i + 1) * w; x++) {
                    const hex = sheet.getHex(x, y);
                    const cell = CELLS[hex];
                    if (cell === undefined) {
                        throw new Error(`${bmpPath}: unknown color ${hex} at (${x}, ${y})`);
                    }
                    row += cell;
                }
                rows.push(row);
            }
            layers.push(rows);
        }

        if (JSON.stringify(layers) !== JSON.stringify(ship.layers)) {
            const match = /"layers"\s*:\s*/.exec(text);
            if (!match) throw new Error(`${dest}: missing "layers" field`);
            const start = match.index + match[0].length;
            const end = findJsonArrayEnd(text, start);
            const replacement = JSON.stringify(layers, null, 2).replaceAll("\n", "\n  ");
            changes.set(dest, text.slice(0, start) + replacement + text.slice(end));
        }
    }

    for (const [dest, text] of changes) {
        fs.writeFileSync(dest, text, "utf8");
        console.log(`Updated ${path.basename(dest)}`);
    }
}

function watchBmps() {
    fs.mkdirSync(OUTPUT, { recursive: true });
    let timer;
    fs.watch(OUTPUT, (_event, filename) => {
        if (filename && !filename.endsWith(".bmp")) return;

        // Editors can emit several events while writing or replacing a sheet.
        clearTimeout(timer);
        timer = setTimeout(() => {
            try {
                importBmps();
            } catch (error) {
                console.error("Import failed:", error.message);
            }
        }, 250);
    });
    console.log(`Watching ${OUTPUT} for BMP changes. Press Ctrl+C to stop.`);
}

const commands = { export: exportBmps, import: importBmps, watch: watchBmps };
const cmd = process.argv[2];

if (!cmd || !(cmd in commands)) {
    console.error(`Usage: node ${path.basename(process.argv[1])} <export|import|watch>`);
    process.exit(1);
}

commands[cmd]();
