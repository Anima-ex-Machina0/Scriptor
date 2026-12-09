"use strict";

const rulingSamples = 19;
const rulingInset = 0.035;
const warpColumns = 64;
const warpLength = 520;

function pageProjection(points) {
    const [p, q, r, s] = points;
    const dx1 = q.x - r.x, dx2 = s.x - r.x;
    const dy1 = q.y - r.y, dy2 = s.y - r.y;
    const dx = p.x - q.x + r.x - s.x, dy = p.y - q.y + r.y - s.y;
    const determinant = dx1 * dy2 - dx2 * dy1;
    const g = (dx * dy2 - dx2 * dy) / determinant;
    const h = (dx1 * dy - dx * dy1) / determinant;
    const a = q.x - p.x + g * q.x, b = s.x - p.x + h * s.x;
    const d = q.y - p.y + g * q.y, e = s.y - p.y + h * s.y;
    return {p, a, b, d, e, g, h};
}

function rulingPeak(profile, target, radius) {
    const first = Math.max(3, Math.ceil(target - radius));
    const last = Math.min(profile.length - 4, Math.floor(target + radius));
    let best = null, bestScore = 0.48;
    for (let i = first; i <= last; i++) {
        const value = profile[i], left = profile[i - 1], right = profile[i + 1];
        if (value < left || value < right) continue;
        const score = value - 1.2 * ((i - target) / radius) ** 2;
        if (score <= bestScore) continue;
        const curvature = 2 * value - left - right;
        const fraction = curvature > 0 ? (right - left) / (2 * curvature) : 0;
        best = i + fraction;
        bestScore = score;
    }
    return best;
}

function rulingWarp(lines) {
    const stride = warpLength + 1;
    const warp = new Float32Array((warpColumns + 1) * stride);
    for (let i = 0; i <= warpColumns; i++) {
        const across = (i / warpColumns - rulingInset) / (1 - 2 * rulingInset);
        const sample = Math.max(0, Math.min(rulingSamples - 1, across * (rulingSamples - 1)));
        const left = Math.floor(sample), right = Math.min(rulingSamples - 1, left + 1);
        const fraction = sample - left;
        const observed = lines.map(({curve}) => curve[left] + (curve[right] - curve[left]) * fraction);
        let row = 0;
        for (let j = 0; j <= warpLength; j++) {
            const point = j / warpLength;
            while (row + 1 < observed.length && observed[row + 1] <= point) row++;
            const next = observed[row + 1];
            const mix = next === undefined ? 0 : Math.max(0, (point - observed[row]) / (next - observed[row]));
            const offset = lines[row].position - observed[row];
            const nextOffset = next === undefined ? offset : lines[row + 1].position - next;
            warp[i * stride + j] = point + offset + (nextOffset - offset) * mix;
        }
    }
    return warp;
}

function mapRuling(warp, across, along) {
    if (!warp) return along;
    const x = across * warpColumns, y = along * warpLength;
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const stride = warpLength + 1;
    const i = ix * stride + iy;
    const nextX = ix < warpColumns ? stride : 0;
    const nextY = iy < warpLength ? 1 : 0;
    const top = warp[i] * (1 - fx) + warp[i + nextX] * fx;
    const bottom = warp[i + nextY] * (1 - fx) + warp[i + nextX + nextY] * fx;
    return top * (1 - fy) + bottom * fy;
}

// Trace from a neighbouring strip so a large cumulative bend cannot move the
// search to the next cell. Share the motion of nearby rows when evidence is weak.
function traceRulingStrip(profile, previous, before, step) {
    const predicted = previous.map((point, i) => before ? point + (point - before[i]) * 0.78 : point);
    const smoothed = [];
    const hits = predicted.map(point => rulingPeak(profile, point, step * 0.44));
    for (let i = 0; i < predicted.length; i++) {
        const offsets = [];
        for (let j = Math.max(0, i - 2); j <= Math.min(predicted.length - 1, i + 2); j++) {
            if (hits[j] !== null) offsets.push(hits[j] - predicted[j]);
        }
        offsets.sort((a, b) => a - b);
        const motion = offsets.length ? (offsets[Math.floor((offsets.length - 1) / 2)] +
            offsets[Math.floor(offsets.length / 2)]) / 2 : 0;
        const offset = hits[i] === null ? motion : hits[i] - predicted[i];
        const trusted = Math.abs(offset - motion) < step * 0.22;
        const point = predicted[i] + (trusted ? offset * 0.8 + motion * 0.2 : motion);
        smoothed.push(Math.max((smoothed[i - 1] ?? -Infinity) + step * 0.36, point));
    }
    return smoothed;
}

function findRuling(profiles) {
    const length = profiles[0].length;
    const from = Math.round(length * 0.05), to = length - from;
    const min = Math.max(5, Math.round(length / 70)), max = Math.round(length / 12);
    const lags = [];
    for (let lag = min; lag <= max; lag++) {
        let product = 0, powerA = 0, powerB = 0;
        for (const profile of profiles) {
            for (let i = from; i < to - lag; i++) {
                const a = profile[i], b = profile[i + lag];
                product += a * b;
                powerA += a * a;
                powerB += b * b;
            }
        }
        lags.push(product / Math.sqrt(powerA * powerB || 1));
    }
    const peaks = lags.map((score, i) => ({score, period: i + min}))
        .filter(({score}, i) => score >= (lags[i - 1] ?? 0) && score >= (lags[i + 1] ?? 0));
    const threshold = Math.max(0.20, Math.max(0, ...lags) * 0.68);
    const candidate = peaks.find(peak => peak.score >= threshold);
    if (!candidate) return null;

    const middle = Math.floor(profiles.length / 2);
    const reference = profiles[middle];
    let best = {score: -Infinity};
    for (let step = candidate.period - 1; step <= candidate.period + 1; step += 0.05) {
        for (let phase = 0; phase < step; phase += 0.5) {
            let score = 0, count = 0;
            for (let y = phase; y < to; y += step) {
                if (y < from) continue;
                const i = Math.round(y);
                score += reference[i];
                count++;
            }
            score /= count;
            if (score > best.score) best = {score, step, phase};
        }
    }
    const step = best.step;
    if (best.score < 0.4) return null;
    const center = best.phase + Math.round((length / 2 - best.phase) / step) * step;
    const anchor = rulingPeak(reference, center, step * 0.38) ?? center;
    let matches = 1;
    const trace = direction => {
        const positions = [];
        let spacing = step;
        for (let current = anchor; ;) {
            const target = current + direction * spacing;
            if (target < 3 || target >= length - 3) break;
            const peak = rulingPeak(reference, target, step * 0.34);
            const next = peak ?? target;
            if (peak !== null) {
                matches++;
                const gap = Math.min(step * 1.2, Math.max(step * 0.8, Math.abs(next - current)));
                spacing = spacing * 0.75 + gap * 0.25;
            }
            positions.push(next);
            current = next;
        }
        return positions;
    };
    const referenceLines = [...trace(-1).reverse(), anchor, ...trace(1)];
    if (matches < referenceLines.length * 0.55) return null;

    const strips = [];
    strips[middle] = referenceLines;
    for (const direction of [-1, 1]) {
        for (let strip = middle + direction; strip >= 0 && strip < profiles.length; strip += direction) {
            const previous = strips[strip - direction], before = strips[strip - 2 * direction];
            strips[strip] = traceRulingStrip(profiles[strip], previous, before, step);
        }
    }
    const lines = referenceLines.map((position, line) => {
        const curve = strips.map((rows, strip) => {
            const left = strips[Math.max(0, strip - 1)][line];
            const right = strips[Math.min(strips.length - 1, strip + 1)][line];
            return (left * 0.14 + rows[line] * 0.72 + right * 0.14) / length;
        });
        return {position: position / length, curve};
    });
    return {step: step / length, lines, warp: rulingWarp(lines)};
}

function scanPhotoGridData(data, srcWidth, srcHeight, corners) {
    const {p, a, b, d, e, g, h} = pageProjection(corners);
    const width = 384, height = 520;
    const luma = new Float32Array(width * height);
    const blue = new Float32Array(luma.length);
    const redSignal = new Float32Array(luma.length);
    const sample = (offset, right, down, fx, fy) =>
        (data[offset] * (1 - fx) + data[offset + right] * fx) * (1 - fy) +
        (data[offset + down] * (1 - fx) + data[offset + down + right] * fx) * fy;
    for (let y = 0; y < height; y++) {
        const v = y / height;
        for (let x = 0; x < width; x++) {
            const u = x / width;
            const z = 1 + g * u + h * v;
            const sx = Math.min(srcWidth - 1, Math.max(0, (p.x + a * u + b * v) / z - 0.5));
            const sy = Math.min(srcHeight - 1, Math.max(0, (p.y + d * u + e * v) / z - 0.5));
            const ix = Math.floor(sx), iy = Math.floor(sy);
            const index = (iy * srcWidth + ix) * 4;
            const right = ix + 1 < srcWidth ? 4 : 0;
            const down = iy + 1 < srcHeight ? srcWidth * 4 : 0;
            const fx = sx - ix, fy = sy - iy;
            const red = sample(index, right, down, fx, fy);
            const green = sample(index + 1, right, down, fx, fy);
            const blueChannel = sample(index + 2, right, down, fx, fy);
            const pixel = y * width + x;
            luma[pixel] = (red + 2 * green + blueChannel) / 4;
            blue[pixel] = (green + blueChannel) / 2 - red;
            redSignal[pixel] = Math.min(24, Math.max(0, red - Math.max(green, blueChannel) - 3));
        }
    }

    function profiles(horizontal) {
        const length = horizontal ? height : width;
        const across = horizontal ? width : height;
        const stride = horizontal ? width : 1;
        return Array.from({length: rulingSamples}, (_, strip) => {
            const center = rulingInset + strip / (rulingSamples - 1) * (1 - 2 * rulingInset);
            const from = Math.round(across * (center - 0.014));
            const to = Math.round(across * (center + 0.014));
            const values = new Float32Array(length);
            for (let line = 3; line < length - 3; line++) {
                for (let i = from; i < to; i++) {
                    const at = horizontal ? line * width + i : i * width + line;
                    const contrast = (luma[at - 3 * stride] + luma[at + 3 * stride]) / 2 - luma[at];
                    const tint = blue[at] - (blue[at - 3 * stride] + blue[at + 3 * stride]) / 2;
                    values[line] += 0.55 * Math.max(-12, Math.min(12, contrast)) +
                        1.5 * Math.max(-10, Math.min(10, tint));
                }
                values[line] /= to - from;
            }
            return values;
        });
    }

    const horizontal = findRuling(profiles(true)), vertical = findRuling(profiles(false));
    const red = new Float32Array(width);
    for (let y = Math.ceil(height * 0.06); y < height * 0.94; y++) {
        for (let x = 0; x < width; x++) {
            const position = mapRuling(vertical?.warp, y / height, x / width);
            const bin = Math.min(width - 1, Math.max(0, Math.round(position * width)));
            red[bin] += redSignal[y * width + x];
        }
    }
    return {horizontal, vertical, red, width, height};
}

// Sample the marked quadrilateral into a rectangular photo of one page.
function cropPhotoPageData(source, srcWidth, srcHeight, points, outWidth, outHeight) {
    const width = Math.max(1, Math.round(outWidth));
    const height = Math.max(1, Math.round(outHeight));
    const pixels = new Uint8ClampedArray(width * height * 4);
    const {p, a, b, d, e, g, h} = pageProjection(points);
    for (let row = 0; row < height; row++) {
        const v = (row + 0.5) / height;
        const x0 = p.x + b * v, y0 = p.y + e * v, z0 = 1 + h * v;
        for (let col = 0; col < width; col++) {
            const u = (col + 0.5) / width;
            const z = z0 + g * u;
            const x = Math.max(0, Math.min(srcWidth - 1, (x0 + a * u) / z - 0.5));
            const y = Math.max(0, Math.min(srcHeight - 1, (y0 + d * u) / z - 0.5));
            const ix = Math.floor(x), iy = Math.floor(y);
            const fx = x - ix, fy = y - iy;
            const index = (iy * srcWidth + ix) * 4;
            const nx = ix + 1 < srcWidth ? 4 : 0;
            const ny = iy + 1 < srcHeight ? srcWidth * 4 : 0;
            const pixel = (row * width + col) * 4;
            for (let channel = 0; channel < 4; channel++) {
                const i = index + channel;
                pixels[pixel + channel] = (source[i] * (1 - fx) + source[i + nx] * fx) * (1 - fy) +
                    (source[i + ny] * (1 - fx) + source[i + ny + nx] * fx) * fy;
            }
        }
    }
    return pixels;
}

function photoHashNoise(index, channel) {
    let n = Math.imul(index + 1, 374761393) ^ Math.imul(channel, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
}

function estimatePhotoOptics(baseData, width, height) {
    const gridW = Math.min(24, Math.max(2, width));
    const gridH = Math.min(32, Math.max(2, height));
    const lumR = new Float32Array(gridW * gridH);
    const lumG = new Float32Array(gridW * gridH);
    const lumB = new Float32Array(gridW * gridH);
    const cellLumas = [];
    for (let gy = 0; gy < gridH; gy++) {
        const y0 = Math.floor(gy * height / gridH);
        const y1 = Math.max(y0 + 1, Math.floor((gy + 1) * height / gridH));
        const yStep = Math.max(1, Math.floor((y1 - y0) / 5));
        for (let gx = 0; gx < gridW; gx++) {
            const x0 = Math.floor(gx * width / gridW);
            const x1 = Math.max(x0 + 1, Math.floor((gx + 1) * width / gridW));
            const xStep = Math.max(1, Math.floor((x1 - x0) / 5));
            cellLumas.length = 0;
            for (let y = y0; y < y1; y += yStep) {
                for (let x = x0; x < x1; x += xStep) {
                    const idx = (y * width + x) * 4;
                    const r = baseData[idx], g = baseData[idx + 1], b = baseData[idx + 2];
                    cellLumas.push({l: r * 0.25 + g * 0.5 + b * 0.25, r, g, b});
                }
            }
            if (!cellLumas.length) {
                const idx = (Math.min(height - 1, y0) * width + Math.min(width - 1, x0)) * 4;
                lumR[gy * gridW + gx] = Math.max(24, baseData[idx]);
                lumG[gy * gridW + gx] = Math.max(24, baseData[idx + 1]);
                lumB[gy * gridW + gx] = Math.max(24, baseData[idx + 2]);
                continue;
            }
            // Use the brightest half of samples in each cell to reject dark ruling lines and creases.
            cellLumas.sort((a, b) => a.l - b.l);
            const start = Math.floor(cellLumas.length / 2);
            let sr = 0, sg = 0, sb = 0, count = 0;
            for (let k = start; k < cellLumas.length; k++) {
                sr += cellLumas[k].r;
                sg += cellLumas[k].g;
                sb += cellLumas[k].b;
                count++;
            }
            const cellIdx = gy * gridW + gx;
            lumR[cellIdx] = Math.max(24, sr / count);
            lumG[cellIdx] = Math.max(24, sg / count);
            lumB[cellIdx] = Math.max(24, sb / count);
        }
    }

    const laps = [];
    const grads = [];
    if (width >= 4 && height >= 4) {
        const step = Math.max(2, Math.floor(Math.min(width, height) / 80));
        for (let y = 1; y < height - 1; y += step) {
            for (let x = 1; x < width - 1; x += step) {
                const idx = (y * width + x) * 4 + 1;
                const c = baseData[idx];
                const avg = 0.25 * (baseData[idx - 4] + baseData[idx + 4] + baseData[idx - width * 4] + baseData[idx + width * 4]);
                const lap = Math.abs(c - avg);
                if (lap <= 22) laps.push(lap);
                const grad = Math.abs(baseData[idx + 4] - baseData[idx - 4]);
                grads.push(grad);
            }
        }
    }
    laps.sort((a, b) => a - b);
    grads.sort((a, b) => a - b);
    const medianLap = laps.length ? laps[Math.floor(laps.length * 0.5)] : 2.0;
    const noiseStd = Math.max(1.0, Math.min(12.0, medianLap / 0.72));
    const p90Grad = grads.length ? grads[Math.floor(grads.length * 0.9)] : 10;
    const sharpnessFactor = p90Grad > 28 ? 0.85 : p90Grad < 10 ? 1.15 : 1.0;
    const blurRadius = Math.max(0.25, Math.min(0.75, (0.28 + Math.max(width, height) / 6000) * sharpnessFactor));
    return {gridW, gridH, lumR, lumG, lumB, noiseStd, blurRadius};
}

function sampleIllumination(optics, x, y, width, height) {
    const gx = Math.max(0, Math.min(optics.gridW - 1, (x + 0.5) / width * optics.gridW - 0.5));
    const gy = Math.max(0, Math.min(optics.gridH - 1, (y + 0.5) / height * optics.gridH - 0.5));
    const ix = Math.floor(gx), iy = Math.floor(gy);
    const fx = gx - ix, fy = gy - iy;
    const nx = ix + 1 < optics.gridW ? 1 : 0;
    const ny = iy + 1 < optics.gridH ? optics.gridW : 0;
    const idx = iy * optics.gridW + ix;
    const bilerp = arr => (arr[idx] * (1 - fx) + arr[idx + nx] * fx) * (1 - fy) +
        (arr[idx + ny] * (1 - fx) + arr[idx + ny + nx] * fx) * fy;
    return [bilerp(optics.lumR), bilerp(optics.lumG), bilerp(optics.lumB)];
}

function blurAlphaBuffer(alphaBuf, width, height, radius) {
    const w = Math.min(0.11, radius * 0.14);
    if (w <= 0.02 || width < 3 || height < 3) return alphaBuf;
    const center = 1 - 2 * w;
    const temp = new Float32Array(alphaBuf.length);
    for (let y = 0; y < height; y++) {
        const row = y * width;
        temp[row] = alphaBuf[row] * (center + w) + alphaBuf[row + 1] * w;
        for (let x = 1; x < width - 1; x++) {
            const i = row + x;
            const c = alphaBuf[i], l = alphaBuf[i - 1], r = alphaBuf[i + 1];
            if (c === 0 && l === 0 && r === 0) continue;
            temp[i] = l * w + c * center + r * w;
        }
        temp[row + width - 1] = alphaBuf[row + width - 2] * w + alphaBuf[row + width - 1] * (center + w);
    }
    const out = new Float32Array(alphaBuf.length);
    for (let x = 0; x < width; x++) {
        out[x] = temp[x] * (center + w) + temp[width + x] * w;
        for (let y = 1; y < height - 1; y++) {
            const i = y * width + x;
            const c = temp[i], u = temp[i - width], d = temp[i + width];
            if (c === 0 && u === 0 && d === 0) continue;
            out[i] = u * w + c * center + d * w;
        }
        const last = (height - 1) * width + x;
        out[last] = temp[last - width] * w + temp[last] * (center + w);
    }
    return out;
}

// Undo perspective, then map the photographed rows and columns back to the
// coordinates used by the handwriting layout.
function projectInkData(source, inkWidth, inkHeight, points, region, scene, canvasWidth, canvasHeight, baseData = null) {
    const {p, a, b, d, e, g, h} = pageProjection(points);
    const left = Math.max(0, Math.floor(Math.min(...points.map(point => point.x))));
    const top = Math.max(0, Math.floor(Math.min(...points.map(point => point.y))));
    const right = Math.min(canvasWidth, Math.ceil(Math.max(...points.map(point => point.x))));
    const bottom = Math.min(canvasHeight, Math.ceil(Math.max(...points.map(point => point.y))));
    if (right <= left || bottom <= top) return null;

    const layerWidth = right - left;
    const layerHeight = bottom - top;
    const pixels = new Uint8ClampedArray(layerWidth * layerHeight * 4);
    const color = scene.color || scene.layout.color;
    const layoutWidth = scene.width ?? scene.layout.width;
    const layoutHeight = scene.height ?? scene.layout.height;
    const ascent = scene.ascent ?? scene.layout.ascent;
    const descent = scene.descent ?? scene.layout.descent;
    const red = parseInt(color.slice(1, 3), 16);
    const green = parseInt(color.slice(3, 5), 16);
    const blue = parseInt(color.slice(5, 7), 16);
    const {horizontalWarp, verticalWarp} = region;
    const minU = region.left / layoutWidth, maxU = region.right / layoutWidth;
    const minV = (region.top - ascent) / layoutHeight;
    const maxV = (region.bottom + descent) / layoutHeight;

    const dist = (i, j) => Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y);
    const avgW = (dist(0, 1) + dist(3, 2)) / 2;
    const avgH = (dist(0, 3) + dist(1, 2)) / 2;
    const supersample = Math.max(inkWidth / Math.max(1, avgW), inkHeight / Math.max(1, avgH)) > 1.15;

    function sampleInk(x, y) {
        const a1 = a - g * x, b1 = b - h * x, x1 = x - p.x;
        const d1 = d - g * y, e1 = e - h * y, y1 = y - p.y;
        const divisor = a1 * e1 - b1 * d1;
        if (!divisor) return 0;
        const u = (x1 * e1 - b1 * y1) / divisor;
        const v = (a1 * y1 - x1 * d1) / divisor;
        if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return 0;
        const straightU = mapRuling(verticalWarp, v, u);
        const straightV = mapRuling(horizontalWarp, u, v);
        if (!(straightU >= minU && straightU <= maxU && straightV >= minV && straightV <= maxV)) return 0;
        const sourceU = straightU - scene.textX;
        const sourceV = (straightV - scene.textY) / scene.textHeight;
        if (!(sourceU >= 0 && sourceU <= 1 && sourceV >= 0 && sourceV <= 1)) return 0;
        const sx = sourceU * (inkWidth - 1), sy = sourceV * (inkHeight - 1);
        const ix = Math.floor(sx), iy = Math.floor(sy);
        const fx = sx - ix, fy = sy - iy;
        const i = (iy * inkWidth + ix) * 4 + 3;
        const nx = ix + 1 < inkWidth ? 4 : 0;
        const ny = iy + 1 < inkHeight ? inkWidth * 4 : 0;
        return (source[i] * (1 - fx) + source[i + nx] * fx) * (1 - fy)
            + (source[i + ny] * (1 - fx) + source[i + ny + nx] * fx) * fy;
    }

    if (!baseData || baseData.length !== layerWidth * layerHeight * 4) {
        for (let row = 0; row < layerHeight; row++) {
            const y = top + row + 0.5;
            for (let col = 0; col < layerWidth; col++) {
                const x = left + col + 0.5;
                const alpha = supersample
                    ? 0.25 * (sampleInk(x - 0.25, y - 0.25) + sampleInk(x + 0.25, y - 0.25) +
                        sampleInk(x - 0.25, y + 0.25) + sampleInk(x + 0.25, y + 0.25))
                    : sampleInk(x, y);
                if (!alpha) continue;
                const j = (row * layerWidth + col) * 4;
                pixels[j] = red;
                pixels[j + 1] = green;
                pixels[j + 2] = blue;
                pixels[j + 3] = alpha;
            }
        }
        return {left, top, width: layerWidth, height: layerHeight, pixels, blended: false};
    }

    const alphaBuf = new Float32Array(layerWidth * layerHeight);
    for (let row = 0; row < layerHeight; row++) {
        const y = top + row + 0.5;
        for (let col = 0; col < layerWidth; col++) {
            const x = left + col + 0.5;
            const alpha = supersample
                ? 0.25 * (sampleInk(x - 0.25, y - 0.25) + sampleInk(x + 0.25, y - 0.25) +
                    sampleInk(x - 0.25, y + 0.25) + sampleInk(x + 0.25, y + 0.25))
                : sampleInk(x, y);
            if (alpha > 0) alphaBuf[row * layerWidth + col] = alpha / 255;
        }
    }

    const optics = estimatePhotoOptics(baseData, layerWidth, layerHeight);
    const softened = blurAlphaBuffer(alphaBuf, layerWidth, layerHeight, optics.blurRadius);
    const opacity = scene.opacity ?? 0.88;
    const ir = red / 255, ig = green / 255, ib = blue / 255;
    const inkL = 0.299 * ir + 0.587 * ig + 0.114 * ib;
    const mr = Math.max(0.05, Math.min(0.96, ir + (inkL - ir) * 0.24));
    const mg = Math.max(0.05, Math.min(0.96, ig + (inkL - ig) * 0.24));
    const mb = Math.max(0.05, Math.min(0.96, ib + (inkL - ib) * 0.24));

    for (let row = 0; row < layerHeight; row++) {
        for (let col = 0; col < layerWidth; col++) {
            const idx = row * layerWidth + col;
            const alpha = softened[idx];
            if (alpha <= 0.002) continue;
            const j = idx * 4;
            const pr = baseData[j], pg = baseData[j + 1], pb = baseData[j + 2];
            const [lr, lg, lb] = sampleIllumination(optics, col, row, layerWidth, layerHeight);
            const localLuma = (lr + 2 * lg + lb) * 0.25;
            const paperLuma = (pr + 2 * pg + pb) * 0.25;
            const grain = (paperLuma - localLuma) / Math.max(32, localLuma);
            const microFlow = photoHashNoise(idx, 9);
            const paperMod = Math.max(0.82, Math.min(1.10, 1 - grain * 0.9 + microFlow * 0.05));
            const coverage = Math.min(1, alpha * opacity * paperMod);

            const flare = 0.045 + 0.055 * (1 - localLuma / 255);
            const targetR = pr * mr * (1 - flare) + lr * flare;
            const targetG = pg * mg * (1 - flare) + lg * flare;
            const targetB = pb * mb * (1 - flare) + lb * flare;

            const outR = pr + (targetR - pr) * coverage;
            const outG = pg + (targetG - pg) * coverage;
            const outB = pb + (targetB - pb) * coverage;

            const lumaNoise = photoHashNoise(idx, 1) * optics.noiseStd * 0.65 * coverage;
            const chromaR = photoHashNoise(idx, 2) * optics.noiseStd * 0.18 * coverage;
            const chromaB = photoHashNoise(idx, 3) * optics.noiseStd * 0.18 * coverage;

            pixels[j] = Math.max(0, Math.min(255, Math.round(outR + lumaNoise + chromaR)));
            pixels[j + 1] = Math.max(0, Math.min(255, Math.round(outG + lumaNoise)));
            pixels[j + 2] = Math.max(0, Math.min(255, Math.round(outB + lumaNoise + chromaB)));
            pixels[j + 3] = 255;
        }
    }
    return {left, top, width: layerWidth, height: layerHeight, pixels, blended: true};
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
    self.onmessage = ({data: message}) => {
        const {id, type, payload} = message;
        try {
            if (type === "scan") {
                const {data, width, height, quads} = payload;
                const result = quads.map(quad => scanPhotoGridData(data, width, height, quad));
                self.postMessage({id, result});
                return;
            }
            if (type === "crop") {
                const {data, srcWidth, srcHeight, points, outWidth, outHeight} = payload;
                const result = cropPhotoPageData(data, srcWidth, srcHeight, points, outWidth, outHeight);
                self.postMessage({id, result}, [result.buffer]);
                return;
            }
            if (type === "project") {
                const {data, inkWidth, inkHeight, points, region, scene, canvasWidth, canvasHeight, baseData} = payload;
                const result = projectInkData(data, inkWidth, inkHeight, points, region, scene,
                    canvasWidth, canvasHeight, baseData || null);
                self.postMessage({id, result}, result ? [result.pixels.buffer] : []);
                return;
            }
            throw new Error(`Unknown photo worker task: ${type}`);
        } catch (error) {
            self.postMessage({id, error: error?.message || String(error)});
        }
    };
} else {
    self.ScriptorPhotoMath = {
        pageProjection,
        rulingWarp,
        mapRuling,
        estimatePhotoOptics,
        scanPhotoGridData,
        cropPhotoPageData,
        projectInkData
    };
}
