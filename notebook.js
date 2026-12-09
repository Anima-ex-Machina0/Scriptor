"use strict";

// Locate the handwritten grid in a full notebook photo.
function notebookInk(data, width, height) {
    const stride = width + 1;
    const light = new Uint32Array(stride * (height + 1));
    for (let y = 0; y < height; y++) {
        let row = 0;
        for (let x = 0; x < width; x++) {
            row += data[(y * width + x) * 4 + 1];
            light[(y + 1) * stride + x + 1] = row + light[y * stride + x + 1];
        }
    }
    const radius = Math.max(8, Math.round(Math.min(width, height) / 48));
    const ink = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
        const top = Math.max(0, y - radius);
        const bottom = Math.min(height, y + radius + 1);
        for (let x = 0; x < width; x++) {
            const key = y * width + x;
            const i = key * 4;
            const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
            // Reject warm surroundings and blue ruling while retaining dense pen strokes.
            if (a < 128 || r - b > 22 || (g - r > 7 && b - r > 11 && g > 75)) continue;
            const left = Math.max(0, x - radius);
            const right = Math.min(width, x + radius + 1);
            const sum = light[bottom * stride + right] - light[bottom * stride + left]
                - light[top * stride + right] + light[top * stride + left];
            const contrast = sum / ((right - left) * (bottom - top)) - g;
            ink[key] = Math.max(0, Math.min(255, (contrast - 18) * 8));
        }
    }
    return ink;
}

function inkComponents(ink, data, width, height) {
    const seen = new Uint8Array(ink.length);
    const queue = new Int32Array(ink.length);
    const parts = [];
    const minArea = Math.max(5, Math.round(width * height / 150000));
    for (let key = 0; key < ink.length; key++) {
        if (seen[key] || ink[key] < 36) continue;
        seen[key] = 1;
        queue[0] = key;
        let count = 1;
        let left = width, top = height, right = 0, bottom = 0;
        let tone = 0;
        for (let i = 0; i < count; i++) {
            const pixel = queue[i];
            tone += data[pixel * 4 + 1];
            const x = pixel % width, y = Math.floor(pixel / width);
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
            for (let dy = Math.max(-1, -y); dy <= Math.min(1, height - 1 - y); dy++) {
                for (let dx = Math.max(-1, -x); dx <= Math.min(1, width - 1 - x); dx++) {
                    const neighbour = pixel + dx + dy * width;
                    if (!seen[neighbour] && ink[neighbour] >= 36) {
                        seen[neighbour] = 1;
                        queue[count++] = neighbour;
                    }
                }
            }
        }
        if (count >= minArea && right - left < width / 6 && bottom - top < height / 6) {
            parts.push({
                left, top, right, bottom, area: count, tone: tone / count,
                x: (left + right) / 2, y: (top + bottom) / 2,
                pixels: queue.slice(0, count)
            });
        }
    }
    return parts;
}

function findAxis(parts, axis, extent, count, capacity) {
    if (count < 2 || extent <= 0 || !parts.length) return null;
    const positions = parts.map(part => part[axis]);
    let best = null;
    const bins = new Float32Array(count);
    for (let step = extent * 0.035; step <= extent / (count - 1); step += Math.max(1, extent / 700)) {
        for (let start = 0; start + (count - 1) * step < extent; start += step / 12) {
            bins.fill(0);
            for (const position of positions) {
                const index = (position - start) / step;
                const nearest = Math.round(index);
                if (nearest < 0 || nearest >= count) continue;
                const offset = Math.abs(index - nearest);
                if (offset < 0.4) bins[nearest] += 1 - (offset / 0.4) ** 2;
            }
            let score = 0;
            for (const bin of bins) score += Math.min(bin, capacity);
            if (!best || score > best.score) best = {start, step, score};
        }
    }
    return best;
}

function findNotebookGlyphs(data, width, height, columns, rows, length) {
    const ink = notebookInk(data, width, height);
    const parts = inkComponents(ink, data, width, height);
    const anchors = parts.filter(part => part.area >= Math.max(20, width * height / 43000)
        && part.right - part.left < width / 9 && part.bottom - part.top < height / 9)
        .sort((a, b) => b.area - a.area).slice(0, length * 2);
    if (anchors.length < Math.ceil(length / 2)) return null;
    const x = findAxis(anchors, "x", width, columns, rows);
    const y = findAxis(anchors, "y", height, rows, columns);
    if (!x || !y) return null;
    const cells = Array.from({length}, () => []);
    for (const part of parts) {
        const col = Math.round((part.x - x.start) / x.step);
        const row = Math.round((part.y - y.start) / y.step);
        if (col < 0 || col >= columns || row < 0 || row >= rows) continue;
        if (part.right - part.left > x.step * 0.92 || part.bottom - part.top > y.step * 0.92) continue;
        const cell = cells[row * columns + col];
        if (cell) cell.push(part);
    }
    const glyphs = cells.map(cell => {
        if (!cell.length) return null;
        const body = cell.reduce((largest, part) => part.area > largest.area ? part : largest);
        // Retain detached marks, including dots, within the same cell.
        const marks = cell.filter(part => part.area >= body.area * 0.018 &&
            part.tone <= body.tone + 42 &&
            part.right >= body.left - x.step * 0.22 && part.left <= body.right + x.step * 0.22 &&
            part.bottom >= body.top - y.step * 0.32 && part.top <= body.bottom + y.step * 0.32);
        return {
            left: Math.min(...marks.map(part => part.left)),
            top: Math.min(...marks.map(part => part.top)),
            right: Math.max(...marks.map(part => part.right)),
            bottom: Math.max(...marks.map(part => part.bottom)),
            marks
        };
    });
    if (glyphs.filter(Boolean).length < Math.ceil(length * 0.65)) return null;
    return {ink, glyphs};
}
