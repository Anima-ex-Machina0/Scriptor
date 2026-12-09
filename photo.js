"use strict";

const photoState = {sources: [], selected: null, background: null, page: 0, marking: false, busy: false};
const pointLabels = [
    "верхний левый угол", "верх корешка", "верхний правый угол",
    "нижний правый угол", "низ корешка", "нижний левый угол"
];
const spreadQuads = [[0, 1, 4, 5], [1, 2, 3, 4]];
const photoSides = {both: [0, 1], left: [0], right: [1]};
const singlePointLabels = [pointLabels[0], pointLabels[2], pointLabels[3], pointLabels[5]];
const photoCrops = new WeakMap();
let photoWorker;
let photoWorkerFailed = false;
let photoTaskId = 0;
let photoRenderVersion = 0;
const photoTasks = new Map();

function runPhotoMathFallback(type, payload) {
    const math = window.ScriptorPhotoMath;
    if (type === "scan") {
        return payload.quads.map(quad => math.scanPhotoGridData(payload.data, payload.width, payload.height, quad));
    }
    if (type === "crop") {
        return math.cropPhotoPageData(payload.data, payload.srcWidth, payload.srcHeight,
            payload.points, payload.outWidth, payload.outHeight);
    }
    if (type === "project") {
        return math.projectInkData(payload.data, payload.inkWidth, payload.inkHeight, payload.points,
            payload.region, payload.scene, payload.canvasWidth, payload.canvasHeight, payload.baseData || null);
    }
    throw new Error(`Unknown photo worker task: ${type}`);
}

function failPhotoWorker(error) {
    photoWorkerFailed = true;
    if (photoWorker) {
        photoWorker.terminate();
        photoWorker = null;
    }
    for (const [, task] of photoTasks) task.reject(error);
    photoTasks.clear();
}

function ensurePhotoWorker() {
    if (photoWorkerFailed || typeof Worker === "undefined") return null;
    if (photoWorker) return photoWorker;
    try {
        const worker = new Worker("/photo-worker.js");
        worker.onmessage = ({data: message}) => {
            const task = photoTasks.get(message.id);
            if (!task) return;
            photoTasks.delete(message.id);
            if (message.error) task.reject(new Error(message.error));
            else task.resolve(message.result);
        };
        worker.onerror = event => failPhotoWorker(new Error(event.message || "Photo worker failed"));
        photoWorker = worker;
        return worker;
    } catch {
        photoWorkerFailed = true;
        return null;
    }
}

function runPhotoTask(type, payload, transfer = []) {
    const worker = ensurePhotoWorker();
    if (!worker) {
        try {
            return Promise.resolve(runPhotoMathFallback(type, payload));
        } catch (error) {
            return Promise.reject(error);
        }
    }
    const id = ++photoTaskId;
    return new Promise((resolve, reject) => {
        photoTasks.set(id, {resolve, reject});
        try {
            worker.postMessage({id, type, payload}, transfer);
        } catch (error) {
            photoTasks.delete(id);
            failPhotoWorker(error);
            reject(error);
        }
    });
}

function validQuad(points, minimumArea) {
    let twiceArea = 0;
    for (let i = 0; i < 4; i++) {
        const a = points[i], b = points[(i + 1) % 4], c = points[(i + 2) % 4];
        if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 0) return false;
        twiceArea += a.x * b.y - a.y * b.x;
    }
    return twiceArea > minimumArea * 2;
}

function photoCorners(source, side) {
    const points = source.marks[source.mode];
    return source.mode === "both" ? spreadQuads[side].map(index => points[index]) : points;
}

function photoIsMapped(source) {
    if (!source || source.marks[source.mode].length !== (source.mode === "both" ? 6 : 4)) return false;
    const {width, height} = source.image;
    return photoSides[source.mode].every(side => validQuad(photoCorners(source, side), width * height * 0.002));
}

async function readPhoto(file) {
    const bitmap = await createImageBitmap(file);
    try {
        const {width, height} = bitmap;
        const maxDim = window.ScriptorAndroid ? 2000 : 3000;
        const scale = Math.min(1, maxDim / Math.max(width, height));
        const image = canvasOf(Math.max(1, width * scale), Math.max(1, height * scale));
        const context = image.getContext("2d");
        context.imageSmoothingQuality = "high";
        context.drawImage(bitmap, 0, 0, image.width, image.height);
        return {file, image, width, height};
    } finally {
        bitmap.close();
    }
}

function openPhotoForExport({file, width, height}) {
    const pixelLimit = window.ScriptorAndroid ? 16_000_000 : 24_000_000;
    const scale = Math.min(1, 8192 / Math.max(width, height), Math.sqrt(pixelLimit / (width * height)));
    if (scale === 1) return createImageBitmap(file);
    return createImageBitmap(file, {
        resizeWidth: Math.max(1, Math.floor(width * scale)),
        resizeHeight: Math.max(1, Math.floor(height * scale)),
        resizeQuality: "high"
    });
}

function photoPreviewLimit(canvas, width, height) {
    const pixels = canvas.clientWidth * window.devicePixelRatio * Math.max(1, height / width);
    const maxDim = window.ScriptorAndroid ? 2400 : 3200;
    return Math.min(maxDim, Math.max(1100, Math.ceil(pixels)));
}

function selectPhoto(source) {
    photoState.selected = source;
    photoState.marking = Boolean(source && !photoIsMapped(source));
}

async function loadPhotos(control, isBackground = false) {
    const files = Array.from(control.files);
    if (!files.length) return;
    control.value = "";
    const inputs = [byId("notebook-photo"), byId("background-photo")];
    for (const input of inputs) input.disabled = true;
    const status = byId("photo-load-status");
    setUiMessage(status, "Открываем снимок…");
    const sources = [];
    let failed = false;
    try {
        for (const file of files) {
            try {
                const photo = await readPhoto(file);
                if (isBackground) photoState.background = photo;
                else sources.push({...photo, name: file.name, mode: "both", marks: {both: []}});
            } catch {
                failed = true;
            }
        }
        if (sources.length) {
            photoState.sources.push(...sources);
            if (!photoState.marking) selectPhoto(sources[0]);
            photoState.page = 0;
            syncPhotoSources();
        }
        setUiMessage(status, failed ? "Не удалось открыть снимок. Попробуйте файл JPG, PNG или WebP." : "");
        updatePhotoPanel();
    } finally {
        for (const input of inputs) input.disabled = false;
    }
}

function markPhoto(source) {
    const notebook = source.image;
    const points = source.marks[source.mode];
    const labels = source.mode === "both" ? pointLabels : singlePointLabels;
    byId("photo-mark-name").textContent = source.name;
    const canvas = byId("photo-marker");
    const longest = Math.max(notebook.width, notebook.height);
    const scale = Math.min(1, 1100 / longest);
    const rasterScale = Math.min(1, photoPreviewLimit(canvas, notebook.width, notebook.height) / longest);
    canvas.width = Math.max(1, Math.round(notebook.width * rasterScale));
    canvas.height = Math.max(1, Math.round(notebook.height * rasterScale));
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(notebook, 0, 0, canvas.width, canvas.height);
    ctx.scale(canvas.width / notebook.width, canvas.height / notebook.height);
    if (points.length) {
        ctx.beginPath();
        points.forEach(({x, y}, index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        if (points.length === labels.length) ctx.closePath();
        if (source.mode === "both" && points.length === labels.length) {
            ctx.moveTo(points[1].x, points[1].y);
            ctx.lineTo(points[4].x, points[4].y);
        }
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 5 / scale;
        ctx.stroke();
        ctx.strokeStyle = "#234c3b";
        ctx.lineWidth = 2 / scale;
        ctx.stroke();
    }
    ctx.font = `bold ${13 / scale}px system-ui`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    points.forEach(({x, y}, index) => {
        ctx.fillStyle = "#234c3b";
        ctx.beginPath();
        ctx.arc(x, y, 11 / scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.fillText(index + 1, x, y);
    });
    byId("photo-undo").disabled = byId("photo-reset").disabled = points.length === 0;
    byId("photo-point-status").textContent = points.length < labels.length
        ? t("Точка {point} из {count}. Отметьте {corner}.",
            {point: points.length + 1, count: labels.length, corner: t(labels[points.length])})
        : photoIsMapped(source)
            ? t("Все точки отмечены.")
            : t("Проверьте порядок углов. Уберите последнюю точку или начните заново.");
    syncPhotoStage(canvas.closest(".photo-stage"));
}

function pointsPath(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    points.slice(1).forEach(({x, y}) => ctx.lineTo(x, y));
    ctx.closePath();
}

async function photoSnapshotAsync() {
    const {sources, background} = photoState;
    const aligned = byId("photo-align").checked;
    const shots = await Promise.all(sources.map(async source => {
        const {name, mode, image} = source;
        const sides = photoSides[mode];
        const points = source.marks[mode].slice();
        const signature = JSON.stringify([mode, points]);
        const corners = mode === "both" ? spreadQuads.map(quad => quad.map(index => points[index])) : [points];
        if (aligned && source.scan?.signature !== signature) {
            if (source.scanPromise?.signature !== signature) {
                const pixels = image.getContext("2d", {willReadFrequently: true}).getImageData(0, 0, image.width, image.height);
                const promise = runPhotoTask("scan", {
                    data: pixels.data,
                    width: pixels.width,
                    height: pixels.height,
                    quads: corners
                }, [pixels.data.buffer]).then(grids => {
                    source.scan = {signature, grids};
                    if (source.scanPromise?.signature === signature) source.scanPromise = null;
                    return grids;
                }, error => {
                    if (source.scanPromise?.signature === signature) source.scanPromise = null;
                    throw error;
                });
                source.scanPromise = {signature, promise};
            }
            await source.scanPromise.promise;
        }
        const regions = sides.map((side, index) => photoRegion(pageLayout, aligned ? source.scan.grids[index] : null,
            side === 0));
        return {source, name, image, mode, sides, points, signature, regions};
    }));
    const startRight = shots[0].mode === "both" && byId("photo-side").value === "right";
    return {
        background, layout: pageLayout, aligned, spreads: paginatePhoto(pageLayout, shots, startRight),
        opacity: settingsNumber("photo-ink") / 100,
        scale: settingsNumber("photo-scale") / 100,
        offsetX: settingsNumber("photo-x") / 100,
        offsetY: settingsNumber("photo-y") / 100,
        textX: settingsNumber("photo-text-x") / 100,
        textY: settingsNumber("photo-text-y") / 100,
        textHeight: settingsNumber("photo-text-height") / 100
    };
}

function photoMargin(grid, onLeft) {
    if (!grid) return null;
    const {red, width, height} = grid;
    const from = Math.round(width * (onLeft ? 0.035 : 0.64));
    const to = Math.round(width * (onLeft ? 0.36 : 0.965));
    let peak = null, score = 0;
    for (let x = from; x < to; x++) {
        const contrast = red[x] - (red[x - 4] + red[x + 4]) / 2;
        if (red[x] / height >= 1.15 && contrast > score) {
            peak = x;
            score = contrast;
        }
    }
    return score / height >= 0.65 ? peak / width : null;
}

function photoRegion(layout, grid, onLeft) {
    const {width, height, ascent, descent, pitch} = layout;
    const skew = Math.tan(settingsNumber("slant") * Math.PI / 180);
    const leftMargin = settingsNumber(onLeft && layout.spread ? "margin-right" : "margin-left");
    const rightMargin = settingsNumber(onLeft && layout.spread ? "margin-left" : "margin-right");
    const red = photoMargin(grid, onLeft);
    const left = Math.max(leftMargin, red !== null && onLeft ? red * width + 0.8 : 0);
    const right = Math.min(width - rightMargin, red !== null && !onLeft ? red * width - 0.8 : width);
    const start = left + Math.max(0, -skew) * ascent;
    const snappedX = grid?.vertical?.lines.find(line => line.position * width >= start);
    const x = snappedX && snappedX.position * width < right - 2 ? snappedX.position * width : start;
    const top = settingsNumber("margin-top") + ascent;
    const bottom = height - settingsNumber("margin-bottom") - descent;
    const baselines = [];
    if (grid?.horizontal) {
        const step = Math.max(1, Math.round(pitch / (grid.horizontal.step * height)));
        for (const line of grid.horizontal.lines.filter(line => line.position * height >= top &&
            line.position * height <= bottom).filter((_, index) => index % step === 0)) {
            baselines.push(line.position * height);
        }
    }
    const detectedRows = baselines.length > 0;
    if (!baselines.length) {
        for (let y = Math.max(top, layout.y); y <= bottom; y += pitch) baselines.push(y);
        if (!baselines.length) baselines.push(top);
    }
    return {left, right: Math.max(left + 0.5, right), x, red, top, bottom,
        width: Math.max(1, right - x - Math.max(0, skew) * ascent),
        baselines, detectedRows, horizontalWarp: grid?.horizontal?.warp, verticalWarp: grid?.vertical?.warp,
        snap: detectedRows || layout.snap};
}

function paginatePhoto(layout, shots, startRight) {
    let cycleLength = 0;
    const slots = shots.flatMap((shot, index) => shot.regions.map((region, page) => {
        cycleLength += region.baselines.length;
        return {end: cycleLength, region, index, page};
    }));
    const initial = startRight ? slots[0].end : 0;
    const rowPlace = row => {
        const offset = row + initial;
        const onCycle = offset % cycleLength;
        const slot = slots.find(candidate => onCycle < candidate.end);
        return {slot, spread: Math.floor(offset / cycleLength) * shots.length + slot.index};
    };
    const lines = layoutDocument(layout.text, layout.measure, row => rowPlace(row).slot.region.width,
        layout.hyphenate, Math.min(...slots.map(slot => slot.region.width)));
    const spreads = [];
    lines.forEach((line, row) => {
        const {spread, slot} = rowPlace(row);
        const shot = shots[slot.index];
        spreads[spread] ??= {shot, pages: shot.regions.map(() => [])};
        spreads[spread].pages[slot.page].push(line);
    });
    return spreads;
}

async function projectInkAsync(ctx, ink, points, scene, region) {
    const left = Math.max(0, Math.floor(Math.min(...points.map(point => point.x))));
    const top = Math.max(0, Math.floor(Math.min(...points.map(point => point.y))));
    const right = Math.min(ctx.canvas.width, Math.ceil(Math.max(...points.map(point => point.x))));
    const bottom = Math.min(ctx.canvas.height, Math.ceil(Math.max(...points.map(point => point.y))));
    if (right <= left || bottom <= top) return;

    const source = ink.getContext("2d", {willReadFrequently: true}).getImageData(0, 0, ink.width, ink.height).data;
    const baseData = ctx.getImageData(left, top, right - left, bottom - top).data;
    const result = await runPhotoTask("project", {
        data: source,
        inkWidth: ink.width,
        inkHeight: ink.height,
        points,
        region: {
            left: region.left,
            right: region.right,
            top: region.top,
            bottom: region.bottom,
            horizontalWarp: region.horizontalWarp,
            verticalWarp: region.verticalWarp
        },
        scene: {
            width: scene.layout.width,
            height: scene.layout.height,
            ascent: scene.layout.ascent,
            descent: scene.layout.descent,
            color: scene.layout.color,
            opacity: scene.opacity,
            textX: scene.textX,
            textY: scene.textY,
            textHeight: scene.textHeight
        },
        canvasWidth: ctx.canvas.width,
        canvasHeight: ctx.canvas.height,
        baseData
    }, [source.buffer, baseData.buffer]);
    if (!result) return;
    const layer = canvasOf(result.width, result.height);
    const layerCtx = layer.getContext("2d");
    layerCtx.putImageData(new ImageData(result.pixels, result.width, result.height), 0, 0);
    ctx.save();
    if (result.blended) {
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
    } else {
        ctx.globalCompositeOperation = "multiply";
        ctx.globalAlpha = scene.opacity;
    }
    ctx.drawImage(layer, result.left, result.top);
    ctx.restore();
    layer.width = layer.height = 1;
}

function photoQuadSize(points) {
    const distance = (a, b) => Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y);
    return {width: (distance(0, 1) + distance(3, 2)) / 2, height: (distance(0, 3) + distance(1, 2)) / 2};
}

// Sample the marked quadrilateral into a rectangular photo of one page.
async function cropPhotoPageAsync(image, points, width, height) {
    const outWidth = Math.max(1, Math.round(width));
    const outHeight = Math.max(1, Math.round(height));
    const input = image instanceof HTMLCanvasElement ? image : canvasOf(image.width, image.height);
    const inputCtx = input.getContext("2d", {willReadFrequently: true});
    if (input !== image) inputCtx.drawImage(image, 0, 0);
    const source = inputCtx.getImageData(0, 0, image.width, image.height).data;
    if (input !== image) input.width = input.height = 1;
    const pixels = await runPhotoTask("crop", {
        data: source,
        srcWidth: image.width,
        srcHeight: image.height,
        points,
        outWidth,
        outHeight
    }, [source.buffer]);
    const canvas = canvasOf(outWidth, outHeight);
    canvas.getContext("2d").putImageData(new ImageData(pixels, outWidth, outHeight), 0, 0);
    return canvas;
}

async function composePhotoAsync(scene, spread, canvas, originals, isCancelled) {
    const {layout} = scene;
    const {shot, pages} = scene.spreads[spread];
    const {mode, regions, sides} = shot;
    const image = originals?.image || shot.image;
    const background = originals?.background || scene.background?.image;
    const points = originals ? shot.points.map(({x, y}) => ({
        x: x * image.width / shot.image.width,
        y: y * image.height / shot.image.height
    })) : shot.points;
    const crop = !background && mode !== "both";
    const {width, height} = crop ? photoQuadSize(points) : (background || image);
    const scale = originals ? 1 : Math.min(1, photoPreviewLimit(canvas, width, height) / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    const target = originals ? canvas : canvasOf(targetWidth, targetHeight);
    target.width = targetWidth;
    target.height = targetHeight;
    try {
        let base = background || image;
        if (crop) {
            const key = `${shot.signature}:${targetWidth}:${targetHeight}`;
            const cached = !originals && photoCrops.get(image);
            base = cached?.key === key ? cached.canvas : await cropPhotoPageAsync(image, points, targetWidth, targetHeight);
            if (!originals) photoCrops.set(image, {key, canvas: base});
            if (isCancelled?.()) return;
        }
        const ctx = target.getContext("2d", {alpha: false});
        ctx.imageSmoothingQuality = "high";
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(base, 0, 0, targetWidth, targetHeight);
        if (crop && originals) base.width = base.height = 1;

        let placed = crop ? [{x: 0, y: 0}, {x: targetWidth, y: 0}, {x: targetWidth, y: targetHeight},
            {x: 0, y: targetHeight}] :
            points.map(({x, y}) => ({x: x * targetWidth / base.width, y: y * targetHeight / base.height}));
        if (background) {
            const minX = Math.min(...points.map(point => point.x));
            const maxX = Math.max(...points.map(point => point.x));
            const minY = Math.min(...points.map(point => point.y));
            const maxY = Math.max(...points.map(point => point.y));
            const bgScale = Math.min(targetWidth / (maxX - minX), targetHeight / (maxY - minY)) * scene.scale;
            const dx = targetWidth * (0.5 + scene.offsetX) - (minX + maxX) / 2 * bgScale;
            const dy = targetHeight * (0.5 + scene.offsetY) - (minY + maxY) / 2 * bgScale;
            placed = points.map(({x, y}) => ({x: x * bgScale + dx, y: y * bgScale + dy}));

            ctx.save();
            pointsPath(ctx, placed);
            ctx.fillStyle = "#000";
            const wideShadow = Math.max(6, targetWidth * 0.022);
            ctx.shadowColor = "#0004";
            ctx.shadowBlur = wideShadow;
            ctx.shadowOffsetX = wideShadow * 0.18;
            ctx.shadowOffsetY = wideShadow * 0.34;
            ctx.fill();
            const contactShadow = Math.max(2, targetWidth * 0.005);
            ctx.shadowColor = "#0005";
            ctx.shadowBlur = contactShadow;
            ctx.shadowOffsetX = contactShadow * 0.2;
            ctx.shadowOffsetY = contactShadow * 0.35;
            ctx.fill();
            ctx.restore();

            ctx.save();
            pointsPath(ctx, placed);
            ctx.clip();
            ctx.drawImage(image, dx, dy, image.width * bgScale, image.height * bgScale);
            ctx.restore();

            ctx.save();
            pointsPath(ctx, placed);
            ctx.strokeStyle = "rgba(0, 0, 0, 0.14)";
            ctx.lineWidth = Math.max(1, targetWidth * 0.0012);
            ctx.stroke();
            ctx.restore();
        }

        for (let index = 0; index < pages.length; index++) {
            if (isCancelled?.()) return;
            const lines = pages[index];
            if (!lines.some(line => line.border || line.text.trim())) continue;
            const side = sides[index];
            const corners = mode === "both" ? spreadQuads[side].map(i => placed[i]) : placed;
            const region = regions[index];
            const projected = photoQuadSize(corners);
            const density = Math.min(Math.sqrt(12_000_000 / (layout.width * layout.height)),
                Math.max(resolution, projected.width / layout.width, projected.height / layout.height));
            const ink = layout.ink(lines, region, spread * 2 + side, density);
            try {
                await projectInkAsync(ctx, ink, corners, scene, region);
            } finally {
                ink.width = ink.height = 1;
            }
        }
        if (!originals && !isCancelled?.()) {
            canvas.width = targetWidth;
            canvas.height = targetHeight;
            canvas.getContext("2d", {alpha: false}).drawImage(target, 0, 0);
        }
    } finally {
        if (!originals) target.width = target.height = 1;
    }
}

async function renderPhotoPreview(token, preferredSource) {
    try {
        const scene = await photoSnapshotAsync();
        if (token !== photoRenderVersion || !photoState.selected || photoState.marking) return;
        if (preferredSource) {
            const page = scene.spreads.findIndex(({shot}) => shot.source === preferredSource);
            if (page >= 0) photoState.page = page;
        }
        photoState.page = Math.max(0, Math.min(photoState.page, scene.spreads.length - 1));
        const {shot} = scene.spreads[photoState.page];
        byId("photo-preview-name").textContent = shot.name;
        byId("photo-number").textContent = `${photoState.page + 1} / ${scene.spreads.length}`;
        byId("photo-total").textContent = t("Фотографий: {count}", {count: scene.spreads.length});
        byId("photo-ruling-status").textContent = scene.aligned
            ? shot.regions.map((region, index) => {
                const cells = region.detectedRows ? "строки найдены" : "шаг из редактора";
                const margin = region.red !== null ? "красное поле найдено" : "поле из редактора";
                return `${t(shot.sides[index] === 0 ? "Слева" : "Справа")} · ${t(cells)}, ${t(margin)}.`;
            }).join(" ") : "";
        byId("photo-previous").disabled = photoState.page === 0;
        byId("photo-next").disabled = photoState.page + 1 === scene.spreads.length;
        const resultCanvas = byId("photo-result");
        await composePhotoAsync(scene, photoState.page, resultCanvas, null,
            () => token !== photoRenderVersion);
        if (token === photoRenderVersion) syncPhotoStage(resultCanvas.closest(".photo-stage"));
    } catch (error) {
        if (token !== photoRenderVersion) return;
        setUiMessage(byId("photo-load-status"), uiText.has(error?.message) ? error.message : "Не удалось открыть снимок. Попробуйте файл JPG, PNG или WebP.");
    }
}

function updatePhotoPanel(preferredSource = null) {
    const token = ++photoRenderVersion;
    const {sources, selected, background, marking} = photoState;
    const pending = sources.filter(source => !photoIsMapped(source)).length;
    const ready = Boolean(selected && !pending && !marking && pageLayout);
    const showMarks = Boolean(selected && !ready);
    byId("photo-empty").hidden = Boolean(selected);
    byId("photo-marking").hidden = !showMarks;
    byId("photo-preview").hidden = !ready;
    byId("photo-adjustment").hidden = !selected;
    byId("photo-downloads").hidden = !ready;
    byId("background-adjustment").hidden = !background;
    byId("clear-background").hidden = !background;
    byId("photo-side-field").hidden = sources[0]?.mode !== "both";
    byId("photo-remap").hidden = showMarks;
    byId("photo-finish-mapping").hidden = Boolean(pending || !marking);
    setUiMessage(byId("photo-source-status"), pending ? "Осталось разметить снимков: {count}." : "", {count: pending});
    const rulingStatus = byId("photo-ruling-status");
    rulingStatus.textContent = "";
    if (showMarks) markPhoto(selected);
    if (!ready) return;
    renderPhotoPreview(token, preferredSource);
}

function jpeg(canvas) {
    return new Promise((resolve, reject) => canvas.toBlob(
        blob => blob ? resolve(blob) : reject(new Error("Не удалось сохранить фотографию.")),
        "image/jpeg", 0.95));
}

const crcTable = Uint32Array.from({length: 256}, (_, index) => {
    let crc = index;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    return crc;
});

function zipEntryParts(name, data, position) {
    const label = new TextEncoder().encode(name);
    let crc = 0xffffffff;
    for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    crc = (crc ^ 0xffffffff) >>> 0;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, label.length, true);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(14, 33, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, label.length, true);
    central.setUint32(42, position, true);
    return {
        localParts: [local.buffer, label, data],
        centralParts: [central.buffer, label],
        localSize: 30 + label.length + data.length,
        centralSize: 46 + label.length
    };
}

function zipEndRecord(count, directorySize, position) {
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, count, true);
    end.setUint16(10, count, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, position, true);
    return end.buffer;
}

function zipPhotos(entries) {
    const body = [], directory = [];
    let position = 0, directorySize = 0;
    if (entries.length > 0xffff) throw new Error("Для одного ZIP слишком много фотографий.");
    for (const {name, data} of entries) {
        const entry = zipEntryParts(name, data, position);
        body.push(...entry.localParts);
        directory.push(...entry.centralParts);
        position += entry.localSize;
        directorySize += entry.centralSize;
        if (position + directorySize + 22 >= 0xffffffff) throw new Error("Фотографии не помещаются в один ZIP.");
    }
    return new Blob([...body, ...directory, zipEndRecord(entries.length, directorySize, position)], {type: "application/zip"});
}

function downloadPhoto(blob, filename) {
    if (window.scriptorAndroidSave) return window.scriptorAndroidSave(blob, filename);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function exportPhotos(all) {
    if (byId("photo-downloads").hidden || photoState.busy) return;
    render();
    const status = byId("photo-export-status");
    const buttons = [byId("save-photo"), byId("save-photos")];
    photoState.busy = true;
    buttons.forEach(button => { button.disabled = true; });
    const canvas = canvasOf(1, 1);
    let background;
    let androidStream;
    try {
        const scene = await photoSnapshotAsync();
        const pages = all ? Array.from({length: scene.spreads.length}, (_, index) => index)
            : [Math.min(photoState.page, scene.spreads.length - 1)];
        if (all && pages.length > 0xffff) throw new Error("Для одного ZIP слишком много фотографий.");
        if (scene.background) background = await openPhotoForExport(scene.background);
        const entries = [];
        const directory = [];
        let position = 0, directorySize = 0;
        const streamZip = all && typeof window.scriptorAndroidOpenStream === "function";
        if (streamZip) androidStream = window.scriptorAndroidOpenStream("scriptor-photos.zip", "application/zip");
        for (const [index, page] of pages.entries()) {
            setUiMessage(status, "Готовим фото {page} из {total}…", {page: index + 1, total: pages.length});
            await new Promise(resolve => setTimeout(resolve, 0));
            const image = await openPhotoForExport(scene.spreads[page].shot.source);
            try {
                await composePhotoAsync(scene, page, canvas, {image, background});
            } finally {
                image.close();
            }
            const blob = await jpeg(canvas);
            const name = `scriptor-${String(page + 1).padStart(3, "0")}.jpg`;
            if (streamZip) {
                const data = new Uint8Array(await blob.arrayBuffer());
                const entry = zipEntryParts(name, data, position);
                position += entry.localSize;
                directorySize += entry.centralSize;
                if (position + directorySize + 22 >= 0xffffffff) throw new Error("Фотографии не помещаются в один ZIP.");
                await androidStream.write(new Blob(entry.localParts));
                directory.push(...entry.centralParts);
            } else if (all) {
                entries.push({name, data: new Uint8Array(await blob.arrayBuffer())});
            } else if (await downloadPhoto(blob, name) === false) {
                setUiMessage(status, "");
                return;
            }
        }
        if (streamZip) {
            await androidStream.write(new Blob([...directory, zipEndRecord(pages.length, directorySize, position)]));
            const saved = await androidStream.finish();
            androidStream = null;
            if (saved === false) {
                setUiMessage(status, "");
                return;
            }
        } else if (all) {
            const archive = zipPhotos(entries);
            entries.length = 0;
            if (await downloadPhoto(archive, "scriptor-photos.zip") === false) {
                setUiMessage(status, "");
                return;
            }
        }
        setUiMessage(status, all ? "Готово фотографий: {count}." : "Фотография готова.", {count: pages.length});
    } catch (error) {
        androidStream?.cancel();
        setUiMessage(status, uiText.has(error.message) ? error.message : "Не удалось сохранить фотографии.");
    } finally {
        canvas.width = canvas.height = 1;
        background?.close();
        photoState.busy = false;
        buttons.forEach(button => { button.disabled = false; });
    }
}

function syncPhotoSources(rebuild = true) {
    const {sources, selected} = photoState;
    const index = sources.indexOf(selected);
    const picker = byId("photo-source");
    if (rebuild) picker.replaceChildren(...sources.map((source, i) => new Option(source.name, i)));
    picker.selectedIndex = index;
    byId("photo-sources").hidden = index < 0;
    byId("photo-source-up").disabled = index <= 0;
    byId("photo-source-down").disabled = index < 0 || index === sources.length - 1;
    if (selected) byId("photo-mode").value = selected.mode;
}

function movePhoto(step) {
    const {sources, selected} = photoState;
    const index = sources.indexOf(selected);
    const target = index + step;
    if (index < 0 || !sources[target]) return;
    sources[index] = sources[target];
    sources[target] = selected;
    photoState.page = 0;
    syncPhotoSources();
    updatePhotoPanel();
}

byId("notebook-photo").addEventListener("change", event => loadPhotos(event.target));
byId("background-photo").addEventListener("change", event => loadPhotos(event.target, true));
byId("clear-background").addEventListener("click", () => {
    photoState.background = null;
    updatePhotoPanel();
});
byId("photo-source").addEventListener("change", event => {
    const selected = photoState.sources[event.target.selectedIndex];
    selectPhoto(selected);
    syncPhotoSources(false);
    updatePhotoPanel(selected);
});
byId("photo-source-up").addEventListener("click", () => movePhoto(-1));
byId("photo-source-down").addEventListener("click", () => movePhoto(1));
byId("photo-source-remove").addEventListener("click", () => {
    const {sources, selected} = photoState;
    const index = sources.indexOf(selected);
    if (index < 0) return;
    sources.splice(index, 1);
    selectPhoto(sources[Math.min(index, sources.length - 1)] ?? null);
    photoState.page = 0;
    syncPhotoSources();
    updatePhotoPanel();
});
byId("photo-mode").addEventListener("change", event => {
    const source = photoState.selected;
    if (!source) return;
    const mode = event.target.value;
    if (mode !== "both" && !source.marks[mode]) {
        const side = photoSides[mode][0];
        const quad = spreadQuads[side].map(index => source.marks.both[index]);
        source.marks[mode] = quad.every(Boolean) && validQuad(quad, source.image.width * source.image.height * 0.002)
            ? quad : [];
    }
    source.mode = mode;
    selectPhoto(source);
    photoState.page = 0;
    updatePhotoPanel(source);
});
byId("photo-marker").addEventListener("click", event => {
    const source = photoState.selected;
    if (!source) return;
    const {image, mode} = source;
    const points = source.marks[mode];
    if (points.length >= (mode === "both" ? 6 : 4)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    points.push({
        x: (event.clientX - rect.left) / rect.width * image.width,
        y: (event.clientY - rect.top) / rect.height * image.height
    });
    if (photoIsMapped(source)) {
        selectPhoto(photoState.sources.find(candidate => !photoIsMapped(candidate)) ?? source);
        syncPhotoSources(false);
    }
    updatePhotoPanel();
});
byId("photo-undo").addEventListener("click", () => {
    const source = photoState.selected;
    source.marks[source.mode].pop();
    photoState.marking = true;
    updatePhotoPanel();
});
byId("photo-reset").addEventListener("click", () => {
    const source = photoState.selected;
    source.marks[source.mode] = [];
    photoState.marking = true;
    updatePhotoPanel();
});
byId("photo-remap").addEventListener("click", () => {
    photoState.marking = true;
    updatePhotoPanel();
});
byId("photo-finish-mapping").addEventListener("click", () => {
    photoState.marking = false;
    updatePhotoPanel(photoState.selected);
});
byId("photo-previous").addEventListener("click", () => {
    photoState.page--;
    updatePhotoPanel();
});
byId("photo-next").addEventListener("click", () => {
    photoState.page++;
    updatePhotoPanel();
});
for (const id of ["photo-side", "photo-ink", "photo-scale", "photo-x", "photo-y",
    "photo-text-x", "photo-text-y", "photo-text-height", "photo-align"]) {
    byId(id).addEventListener("input", () => updatePhotoPanel());
}
byId("save-photo").addEventListener("click", () => exportPhotos(false));
byId("save-photos").addEventListener("click", () => exportPhotos(true));
document.addEventListener("scriptor-tabchange", event => {
    if (event.detail !== "photo-tab") return;
    render();
    updatePhotoPanel();
});
document.addEventListener("scriptor-languagechange", () => updatePhotoPanel());
let photoResizeFrame;
window.addEventListener("resize", () => {
    if (byId("photo-panel").hidden || !photoState.selected) return;
    cancelAnimationFrame(photoResizeFrame);
    photoResizeFrame = requestAnimationFrame(() => updatePhotoPanel());
});

const photoZoomKey = "scriptor-photo-zoom";
const photoStages = Array.from(document.querySelectorAll(".photo-stage"));
let photoZoom = 1;
let photoZoomRenderTimer = 0;
try {
    const savedZoom = Number(localStorage.getItem(photoZoomKey));
    if (Number.isFinite(savedZoom) && savedZoom >= 0.5 && savedZoom <= 3.0) photoZoom = savedZoom;
} catch {}

function syncPhotoStage(stage) {
    if (!stage) return;
    const canvas = stage.firstElementChild;
    if (!canvas || stage.clientWidth <= 0 || canvas.width <= 1 || canvas.height <= 1) return;
    const maxW = Math.max(120, stage.clientWidth - 16);
    const maxH = Math.max(120, (parseFloat(getComputedStyle(stage).maxHeight) || window.innerHeight * 0.72) - 20);
    const fitScale = Math.min(maxW / canvas.width, maxH / canvas.height);
    const baseWidth = Math.max(120, Math.round(canvas.width * fitScale));
    stage.style.setProperty("--photo-base-width", `${baseWidth}px`);
}

function applyPhotoZoom(next, persist = true) {
    const centers = photoStages.map(stage => {
        if (stage.clientWidth <= 0) return null;
        return {
            stage,
            relX: stage.scrollWidth > stage.clientWidth
                ? (stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth : 0.5,
            relY: stage.scrollHeight > stage.clientHeight
                ? (stage.scrollTop + stage.clientHeight / 2) / stage.scrollHeight : 0.5
        };
    });
    photoZoom = Math.min(3.0, Math.max(0.5, Math.round(next * 100) / 100));
    byId("photo-panel").style.setProperty("--photo-zoom", String(photoZoom));
    const label = `${Math.round(photoZoom * 100)}%`;
    byId("photo-zoom-reset").textContent = label;
    byId("photo-mark-zoom-reset").textContent = label;
    byId("photo-zoom-out").disabled = byId("photo-mark-zoom-out").disabled = photoZoom <= 0.5;
    byId("photo-zoom-in").disabled = byId("photo-mark-zoom-in").disabled = photoZoom >= 3.0;
    for (const stage of photoStages) {
        stage.classList.toggle("zoomed", photoZoom !== 1);
        stage.classList.toggle("zoomed-in", photoZoom > 1);
        syncPhotoStage(stage);
    }
    for (const entry of centers) {
        if (!entry) continue;
        const {stage, relX, relY} = entry;
        stage.scrollLeft = Math.max(0, relX * stage.scrollWidth - stage.clientWidth / 2);
        stage.scrollTop = Math.max(0, relY * stage.scrollHeight - stage.clientHeight / 2);
    }
    if (persist) {
        try { localStorage.setItem(photoZoomKey, String(photoZoom)); } catch {}
    }
    if (photoState.selected) {
        clearTimeout(photoZoomRenderTimer);
        photoZoomRenderTimer = setTimeout(() => updatePhotoPanel(), 80);
    }
}

byId("photo-zoom-out").addEventListener("click", () => applyPhotoZoom(photoZoom - 0.25));
byId("photo-zoom-in").addEventListener("click", () => applyPhotoZoom(photoZoom + 0.25));
byId("photo-zoom-reset").addEventListener("click", () => applyPhotoZoom(1));
byId("photo-mark-zoom-out").addEventListener("click", () => applyPhotoZoom(photoZoom - 0.25));
byId("photo-mark-zoom-in").addEventListener("click", () => applyPhotoZoom(photoZoom + 0.25));
byId("photo-mark-zoom-reset").addEventListener("click", () => applyPhotoZoom(1));
for (const stage of photoStages) {
    stage.addEventListener("wheel", event => {
        if (!event.ctrlKey) return;
        event.preventDefault();
        applyPhotoZoom(photoZoom + (event.deltaY < 0 ? 0.25 : -0.25));
    }, {passive: false});
}

const photoResult = byId("photo-result");
const photoPreviewStage = photoResult.closest(".photo-stage");
let photoPan = null;
photoResult.addEventListener("pointerdown", event => {
    if (event.button !== 0 || photoZoom <= 1 || !photoPreviewStage) return;
    photoPan = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        left: photoPreviewStage.scrollLeft,
        top: photoPreviewStage.scrollTop
    };
    photoResult.classList.add("dragging");
    photoResult.setPointerCapture(event.pointerId);
});
photoResult.addEventListener("pointermove", event => {
    if (!photoPan || event.pointerId !== photoPan.id) return;
    photoPreviewStage.scrollLeft = photoPan.left - (event.clientX - photoPan.x);
    photoPreviewStage.scrollTop = photoPan.top - (event.clientY - photoPan.y);
});
const endPhotoPan = () => {
    if (!photoPan) return;
    photoPan = null;
    photoResult.classList.remove("dragging");
};
photoResult.addEventListener("pointerup", endPhotoPan);
photoResult.addEventListener("pointercancel", endPhotoPan);
photoResult.addEventListener("lostpointercapture", endPhotoPan);

applyPhotoZoom(photoZoom, false);
updatePhotoPanel();
