"use strict";

const byId = id => document.getElementById(id);
byId("about").addEventListener("click", () => byId("about-dialog").showModal());
const bidi = bidi_js();
const resolution = 8;
const storageKey = "scriptor-handwriting-v1";
const defaultFont = '"Segoe Print", "Comic Sans MS", cursive';
let library = initialLibrary();
library.profiles[0].glyphs = new Map();
let libraryReady = false;
let editSampleVersion = 0;
let frame;
let pageLayout;
let preferredRow;
let navigationX;
let dragSelection;
let revealCaret = false;

function settingsNumber(id) {
    const control = byId(id);
    return Math.min(Number(control.max), Math.max(Number(control.min), Number(control.value || control.defaultValue)));
}

function canvasOf(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width);
    canvas.height = Math.round(height);
    return canvas;
}

function previewResolution(width, displayedWidth) {
    return Math.min(20, Math.max(resolution, Math.ceil(displayedWidth * window.devicePixelRatio / width)));
}

function readImage(file) {
    return createImageBitmap(file);
}

function selectedProfile() {
    return library.profiles.find(profile => profile.id === library.selected);
}

function displayProfileName(profile) {
    return profile.id === "russian-original" && profile.name === "Основной" ? t(profile.name) : profile.name;
}

function profileLabel(profile) {
    return `${t(sampleLanguages.get(profile.language).label)} · ${displayProfileName(profile)}`;
}

function updateProfileDeleteButton() {
    const profile = selectedProfile();
    const blankDefault = library.profiles.length === 1 && profile?.id === "russian-original" && !profile.glyphs.size;
    byId("clear").disabled = !libraryReady || !profile || blankDefault ||
        byId("sample").disabled || byId("backup-open").disabled;
}

function selectedSheet(profile = selectedProfile()) {
    return profileSheets(profile)[Number(byId("sample-sheet").value)] || profileSheets(profile)[0];
}

function activateProfile(profile, {exclusive = false} = {}) {
    library.selected = profile.id;
    if (!profile.glyphs.size) return;
    if (exclusive) {
        library.active = [profile.id, ...library.active.filter(id =>
            library.profiles.find(item => item.id === id)?.language !== profile.language)];
        return;
    }
    if (!library.active.includes(profile.id)) library.active = [profile.id, ...library.active];
}

function setProfileActive(profile, enabled) {
    if (!profile || !profile.glyphs.size) return;
    if (enabled) {
        if (!library.active.includes(profile.id)) library.active = [profile.id, ...library.active];
    } else {
        library.active = library.active.filter(id => id !== profile.id);
    }
}

function activeProfiles() {
    return library.active.map(id => library.profiles.find(profile => profile.id === id)).filter(Boolean);
}

function refreshProfiles({saved = false, message = ""} = {}) {
    editSampleVersion++;
    const profile = selectedProfile();
    const label = sampleLanguages.get(profile.language).label;
    const previousSheet = Number(byId("sample-sheet").value);
    const sheets = profileSheets(profile);
    const alphabetLength = sheets.reduce((sum, sheet) => sum + sheet.alphabet.length, 0);
    byId("sample-sheet").replaceChildren(...sheets.map((sheet, index) =>
        new Option(t("Лист {page} из {total} · {count} знаков",
            {page: index + 1, total: sheets.length, count: sheet.alphabet.length}), index)));
    byId("sample-sheet").value = Math.min(previousSheet, sheets.length - 1);
    byId("sample-sheet-field").hidden = sheets.length === 1;
    const {rows, columns} = selectedSheet(profile);
    const smallSheet = rows < 3 || columns < 3;
    byId("sample-source").querySelector('[value="notebook"]').disabled = smallSheet;
    if (smallSheet) byId("sample-source").value = "template";
    const options = library.profiles.map(item => new Option(profileLabel(item), item.id));
    byId("sample-profile").replaceChildren(...options);
    byId("sample-profile").value = profile.id;
    const activeCheck = byId("profile-active");
    activeCheck.checked = library.active.includes(profile.id);
    activeCheck.disabled = !libraryReady || !profile.glyphs.size;
    const active = activeProfiles();
    byId("profile-summary").textContent = active.length
        ? t("В документе: {samples}.", {samples: active.map(item =>
            `${displayProfileName(item)} (${t(sampleLanguages.get(item.language).label)})`).join(", ")})
        : t("Загрузите фото, чтобы использовать образец в документе.");
    byId("editor-sample-status").textContent = active.length
        ? t("Активных образцов: {count}.", {count: active.length})
        : t("Загрузите фото заполненного шаблона, чтобы писать своим почерком.");
    byId("sample-dimensions").textContent = t("Шаблон «{label}»: столбцов {columns}, строк {rows}. Пишите с равным шагом.",
        {label: t(label), columns, rows});
    byId("sample-status").textContent = [
        profile.glyphs.size ? t("Знаков в образце: {count} из {total}.",
            {count: profile.glyphs.size, total: alphabetLength}) : "",
        t(message)
    ].filter(Boolean).join(" ");
    updateProfileDeleteButton();
    const view = byId("sample-view");
    const savedOption = view.querySelector('[value="saved"]');
    savedOption.disabled = savedOption.hidden = !profile.glyphs.size;
    if (saved && profile.glyphs.size) view.value = "saved";
    if (view.value === "saved" && !profile.glyphs.size) view.value = "example";
    renderSamplePreview();
    scheduleRender();
}

async function persistProfiles() {
    try {
        await writeProfileLibrary(library);
    } catch {
        byId("sample-status").textContent = t("Библиотека доступна в этом окне. Сохраните резервную копию перед закрытием.");
    }
}

async function restoreProfiles() {
    let message = "";
    try {
        let saved;
        try { saved = await readProfileLibrary(); } catch {
            message = "Хранилище библиотеки недоступно. Изменения останутся в этом окне.";
        }
        const legacy = !saved && JSON.parse(localStorage.getItem(storageKey) || "[]");
        library = await decodeLibrary(saved || initialLibrary(legacy));
        if (!saved && legacy.length && !message) {
            try { await writeProfileLibrary(library); } catch {
                message = "Библиотека доступна в этом окне. Сохраните резервную копию перед закрытием.";
            }
        }
    } catch {
        message = "Не удалось загрузить библиотеку почерков.";
    }
    libraryReady = true;
    for (const id of ["sample", "sample-profile", "profile-add", "backup-save", "backup-open"]) {
        byId(id).disabled = false;
    }
    refreshProfiles({message});
}

function extractGlyphs(image, {alphabet, columns, rows}) {
    const cell = 96;
    const canvas = canvasOf(cell * columns, cell * rows);
    const ctx = canvas.getContext("2d", {willReadFrequently: true});
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const result = new Map();
    alphabet.forEach((char, index) => {
        const x = index % columns * cell + 8;
        const y = Math.floor(index / columns) * cell + 23;
        const width = cell - 16;
        const height = cell - 29;
        const pixels = ctx.getImageData(x, y, width, height);
        let left = width, right = -1, top = height, bottom = -1, count = 0;
        for (let row = 0; row < height; row++) {
            for (let col = 0; col < width; col++) {
                const i = (row * width + col) * 4;
                const dark = Math.min(pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]);
                const alpha = Math.min(255, Math.max(0, (156 - dark) * 4));
                pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 0;
                pixels.data[i + 3] = alpha;
                if (alpha > 60) {
                    left = Math.min(left, col);
                    right = Math.max(right, col);
                    top = Math.min(top, row);
                    bottom = Math.max(bottom, row);
                    count++;
                }
            }
        }
        if (count < 6) return;
        const glyph = canvasOf(right - left + 1, bottom - top + 1);
        glyph.getContext("2d").putImageData(pixels, -left, -top);
        result.set(char, {image: glyph, bottom: bottom - 49});
    });
    return result;
}

function extractNotebookGlyphs(image, {alphabet, columns, rows, capitals}) {
    const ratio = Math.min(1, 1440 / Math.max(image.width, image.height));
    const canvas = canvasOf(image.width * ratio, image.height * ratio);
    const ctx = canvas.getContext("2d", {willReadFrequently: true});
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const {width, height} = canvas;
    const pixels = ctx.getImageData(0, 0, width, height);
    const result = findNotebookGlyphs(pixels.data, width, height, columns, rows, alphabet.length);
    if (!result) {
        throw new Error(t("Не удалось найти ряды знаков. Проверьте сетку {columns} × {rows} и попробуйте снимок прямо сверху.",
            {columns, rows}));
    }
    const capitalGlyphs = result.glyphs.filter((glyph, index) => glyph && capitals.includes(alphabet[index]));
    const capitalHeights = (capitalGlyphs.length ? capitalGlyphs : result.glyphs.filter(Boolean))
        .map(glyph => glyph.bottom - glyph.top + 1).sort((a, b) => a - b);
    const medianHeight = capitalHeights[Math.floor(capitalHeights.length / 2)] || height / 25;
    const scale = 32 / medianHeight;
    const sample = new Map();
    result.glyphs.forEach((glyph, index) => {
        if (!glyph) return;
        const char = alphabet[index];
        const shape = canvasOf(glyph.right - glyph.left + 1, glyph.bottom - glyph.top + 1);
        const shapeCtx = shape.getContext("2d");
        const mask = shapeCtx.createImageData(shape.width, shape.height);
        for (const mark of glyph.marks) {
            for (const pixel of mark.pixels) {
                const x = pixel % width - glyph.left;
                const y = Math.floor(pixel / width) - glyph.top;
                mask.data[(y * shape.width + x) * 4 + 3] = result.ink[pixel];
            }
        }
        shapeCtx.putImageData(mask, 0, 0);
        const normalized = canvasOf(Math.max(1, shape.width * scale), Math.max(1, shape.height * scale));
        normalized.getContext("2d").drawImage(shape, 0, 0, normalized.width, normalized.height);
        const bottom = char === "—" ? -7 : "ДЦЩдзруфцщgjpqyβγζηρφχψ,;".includes(char)
            ? Math.min(8, normalized.height / 4) : 0;
        sample.set(char, {image: normalized, bottom});
    });
    return sample;
}

function printSize(width, height) {
    byId("print-size").textContent = `@page { size: ${width}mm ${height}mm; margin: 0; }`;
}

const templateCell = 20;

function drawTemplateGrid(ctx, left, top, view, sheet = selectedSheet()) {
    const profile = selectedProfile();
    const {alphabet, columns, rows} = sheet;
    const cell = templateCell;
    ctx.lineWidth = 0.2;
    ctx.strokeStyle = "#aaa";
    ctx.beginPath();
    for (let row = 0; row <= rows; row++) {
        ctx.moveTo(left, top + row * cell);
        ctx.lineTo(left + columns * cell, top + row * cell);
    }
    for (let col = 0; col <= columns; col++) {
        ctx.moveTo(left + col * cell, top);
        ctx.lineTo(left + col * cell, top + rows * cell);
    }
    ctx.stroke();
    alphabet.forEach((char, index) => {
        const x = left + index % columns * cell;
        const y = top + Math.floor(index / columns) * cell;
        ctx.textAlign = "left";
        ctx.font = "3px sans-serif";
        ctx.fillStyle = "#444";
        ctx.fillText(char, x + 2, y + 3.5, 16);
        ctx.fillStyle = "#aaa";
        ctx.fillRect(x + 1, y + 15, 1.5, 0.25);
        ctx.fillRect(x + 17.5, y + 15, 1.5, 0.25);
        if (view === "example") {
            ctx.textAlign = "center";
            ctx.font = `italic 12px ${defaultFont}`;
            ctx.fillStyle = "#243876";
            ctx.fillText(char, x + cell / 2, y + 15, 14);
        } else if (view === "saved") {
            const glyph = profile.glyphs.get(char);
            if (!glyph) return;
            const scale = Math.min(0.29, 15 / glyph.image.width, 13 / glyph.image.height);
            const w = glyph.image.width * scale, h = glyph.image.height * scale;
            ctx.drawImage(glyph.image, x + (cell - w) / 2, y + 15 + glyph.bottom * scale - h, w, h);
        }
    });
    ctx.fillStyle = "#eee";
    for (let index = alphabet.length; index < columns * rows; index++) {
        const x = left + index % columns * cell;
        const y = top + Math.floor(index / columns) * cell;
        ctx.fillRect(x + 0.2, y + 0.2, cell - 0.4, cell - 0.4);
    }
}

function renderSamplePreview() {
    const {alphabet, columns, rows} = selectedSheet();
    const view = byId("sample-view").value;
    const width = columns * templateCell + 2;
    const height = rows * templateCell + 2;
    const preview = byId("sample-preview");
    const density = previewResolution(width, Math.min(750, preview.clientWidth));
    const canvas = canvasOf(width * density, height * density);
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `${byId("sample-view").selectedOptions[0].text}: ${columns} × ${rows}`);
    canvas.textContent = Array.from({length: rows}, (_, row) =>
        alphabet.slice(row * columns, (row + 1) * columns).join(" ")).join("\n");
    const ctx = canvas.getContext("2d");
    ctx.scale(density, density);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    drawTemplateGrid(ctx, 1, 1, view);
    preview.replaceChildren(canvas);
    byId("sample-hint").textContent = t({
        example: "Синие знаки показывают порядок и расположение. Серые клетки в конце оставьте пустыми.",
        blank: "Впишите знаки по подписям. Для загрузки сфотографируйте всю таблицу в пределах внешней рамки.",
        saved: "Сверьте извлечённые знаки с подписями. Для пропусков Scriptor использует другие активные образцы или шрифт."
    }[view]);
}

function prepareTemplatePrint() {
    const {label} = sampleLanguages.get(selectedProfile().language);
    const sheets = profileSheets(selectedProfile());
    const pages = sheets.map((sheet, index) => {
        const canvas = canvasOf(210 * resolution, 297 * resolution);
        const ctx = canvas.getContext("2d");
        ctx.scale(resolution, resolution);
        ctx.textAlign = "left";
        ctx.direction = document.documentElement.dir || "ltr";
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, 210, 297);
        ctx.fillStyle = "#222";
        ctx.font = "5px sans-serif";
        ctx.fillText(`Scriptor · ${t(label)} · ${index + 1} / ${sheets.length}`, 15, 16, 180);
        ctx.font = "3px sans-serif";
        ctx.fillText(t("Напишите каждый знак ниже подписи. Короткие отметки показывают базовую линию."), 15, 23, 180);
        drawTemplateGrid(ctx, 15, 32, "blank", sheet);
        return canvas;
    });
    byId("calibration").replaceChildren(...pages);
    document.body.classList.add("template");
    printSize(210, 297);
}

const glyphTints = new WeakMap();
const glyphDeforms = new WeakMap();
const glyphAnchors = new WeakMap();

function tintGlyphs(color) {
    const available = new Map();
    for (const profile of activeProfiles()) {
        for (const [char, glyph] of profile.glyphs) {
            let tint = glyphTints.get(glyph.image);
            if (tint?.color !== color) {
                const image = canvasOf(glyph.image.width, glyph.image.height);
                const ctx = image.getContext("2d", {willReadFrequently: true});
                ctx.drawImage(glyph.image, 0, 0);
                ctx.globalCompositeOperation = "source-in";
                ctx.fillStyle = color;
                ctx.fillRect(0, 0, image.width, image.height);
                tint = {color, image};
                glyphTints.set(glyph.image, tint);
            }
            const tinted = {...glyph, image: tint.image};
            const list = available.get(char);
            if (list) list.push(tinted);
            else available.set(char, [tinted]);
        }
    }
    return available;
}

function deformParams(glyph, body, variant, strength) {
    if (strength <= 0) return null;
    const width = glyph.image.width;
    const seed = variant + 17;
    return {
        bowX: Math.min(4.0, body * 0.18, width * 0.20) * strength * handwritingNoise(seed, 101),
        sCurveX: Math.min(1.1, body * 0.05, width * 0.06) * strength * handwritingNoise(seed, 102),
        stretchY: Math.min(1.6, body * 0.075) * strength * handwritingNoise(seed, 103),
        gradY: 0.12 * strength * handwritingNoise(seed, 107),
        inkGain: 1 + 0.06 * strength * handwritingNoise(seed, 108)
    };
}

function deformPoint(x, y, width, body, params) {
    if (!params) return {dx: 0, dy: 0};
    const t = Math.max(0, Math.min(1, -y / body));
    const dx = 4 * t * (1 - t) * params.bowX + Math.sin(Math.PI * 2 * t) * params.sCurveX;
    const dy = 4 * t * (1 - t) * params.stretchY;
    return {dx, dy};
}

function deformGlyph(glyph, body, variant, params, color, variationKey) {
    if (!params) return {image: glyph.image, padX: 0, padY: 0};
    const {width, height} = glyph.image;
    const baseline = height - glyph.bottom;
    let cached = glyphDeforms.get(glyph.image);
    if (cached?.variationKey !== variationKey || cached.baseline !== baseline || cached.color !== color) {
        const alpha = glyph.image.getContext("2d", {willReadFrequently: true}).getImageData(0, 0, width, height).data;
        cached = {variationKey, baseline, color, alpha, shapes: new Map()};
        glyphDeforms.set(glyph.image, cached);
    }
    if (cached.shapes.has(variant)) return cached.shapes.get(variant);

    const padX = Math.ceil(Math.abs(params.bowX) + Math.abs(params.sCurveX) + 1);
    const padY = Math.ceil(Math.abs(params.stretchY) + 1);
    const image = canvasOf(width + 2 * padX, height + 2 * padY);
    const ctx = image.getContext("2d");
    const pixels = ctx.createImageData(image.width, image.height);
    const sampleAlpha = (ix, iy) => ix >= 0 && ix < width && iy >= 0 && iy < height
        ? cached.alpha[(iy * width + ix) * 4 + 3] : 0;

    for (let y = 0; y < image.height; y++) {
        const localY = y + 0.5 - padY - baseline;
        const t = Math.max(0, Math.min(1, -localY / body));
        for (let x = 0; x < image.width; x++) {
            const localX = x - padX;
            const {dx, dy} = deformPoint(localX, localY, width, body, params);
            const sourceX = localX - dx;
            const sourceY = y - padY - dy;
            const ix = Math.floor(sourceX);
            const iy = Math.floor(sourceY);
            const fx = sourceX - ix;
            const fy = sourceY - iy;
            const a00 = sampleAlpha(ix, iy);
            const a10 = sampleAlpha(ix + 1, iy);
            const a01 = sampleAlpha(ix, iy + 1);
            const a11 = sampleAlpha(ix + 1, iy + 1);
            const a = (a00 * (1 - fx) + a10 * fx) * (1 - fy) + (a01 * (1 - fx) + a11 * fx) * fy;
            if (a <= 0) continue;
            const gain = params.inkGain * (1 + params.gradY * (t - 0.5));
            pixels.data[(y * image.width + x) * 4 + 3] = Math.max(0, Math.min(255, Math.round(a * gain)));
        }
    }
    ctx.putImageData(pixels, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, image.width, image.height);
    const shape = {image, padX, padY};
    cached.shapes.set(variant, shape);
    return shape;
}

function glyphConnections(char, glyph) {
    const cached = glyphAnchors.get(glyph.image);
    if (cached && cached.char === char && cached.bottom === glyph.bottom) return cached.value;
    const {width, height} = glyph.image;
    const alpha = glyph.image.getContext("2d").getImageData(0, 0, width, height).data;
    const ink = (x, y) => alpha[(y * width + x) * 4 + 3] >= 110;
    const baseline = height - glyph.bottom;
    const bodyHeight = Math.min(height, baseline);
    const cacheAnchor = value => {
        glyphAnchors.set(glyph.image, {char, bottom: glyph.bottom, value});
        return value;
    };
    if (bodyHeight <= 1) return cacheAnchor(null);

    // Use a typical short cross-section of the ink for the connecting line.
    const runs = [];
    for (let x = 0; x < width; x++) {
        let run = 0;
        for (let y = 0; y <= height; y++) {
            if (y < height && ink(x, y)) {
                run++;
            } else if (run) {
                runs.push(run);
                run = 0;
            }
        }
    }
    if (!runs.length) return cacheAnchor(null);
    runs.sort((a, b) => a - b);
    const thickness = Math.min(4, runs[Math.floor(runs.length / 2)]);

    function findAnchor(entry, heightFraction, minX = 0, toleranceFraction = 0.17) {
        const target = baseline - bodyHeight * heightFraction;
        const tolerance = Math.max(2, bodyHeight * toleranceFraction);
        const first = Math.max(0, Math.ceil(target - tolerance));
        const last = Math.min(height - 1, Math.floor(target + tolerance));
        let best = null;
        for (let y = first; y <= last; y++) {
            for (let distance = 0; distance < width; distance++) {
                const x = entry ? distance : width - 1 - distance;
                if (x < minX || !ink(x, y)) continue;
                const score = distance + Math.abs(y - target) * 0.85;
                if (!best || score < best.score) best = {x, y, score};
                break;
            }
        }
        return best && {x: best.x + 0.5, y: best.y + 0.5 - baseline};
    }

    if (char === "р") {
        // The exit is on the right-hand shoulder, above the descending stem.
        return cacheAnchor({entry: findAnchor(true, 0.37), exit: findAnchor(false, 0.46, Math.floor(width * 0.55), 0.25), thickness});
    }
    const lowerChar = char.toLowerCase();
    return cacheAnchor({
        entry: findAnchor(true, "абвгдеёзосфъьэюabcdegoq".includes(char) ? 0.42 : 0.20),
        exit: findAnchor(false, "овфъьэovw".includes(lowerChar) ? 0.44 : 0.19),
        thickness
    });
}

function handwritingNoise(position, channel) {
    let n = Math.imul(position + 1, 374761393) ^ Math.imul(channel, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
}

function drawConnection(ctx, previous, next, size, scale, variation, position) {
    if (!previous?.exit || !next.entry) return;
    const {point: rawStart, nominal: baseStart} = previous.exit;
    const {point: rawEnd, nominal: baseEnd} = next.entry;
    const baseGap = baseEnd.x - baseStart.x;
    if (baseGap <= 0 || baseGap > size * 0.53 || Math.abs(baseEnd.y - baseStart.y) > size * 0.65) return;
    const gap = rawEnd.x - rawStart.x;
    if (gap <= 0 || gap > size * (0.56 + 0.14 * variation) ||
        Math.abs(rawEnd.y - rawStart.y) > size * (0.65 + 0.12 * variation)) return;
    const width = Math.max(scale, (previous.thickness + next.thickness) * scale * 0.40);
    const embed = Math.min(width * 0.25, gap * 0.12);
    const start = {x: rawStart.x - embed, y: rawStart.y};
    const end = {x: rawEnd.x + embed, y: rawEnd.y};
    const span = end.x - start.x;
    const dy = end.y - start.y;
    const reach = handwritingNoise(position, 5) * variation;
    const bend = handwritingNoise(position, 6) * variation;
    const sag = Math.abs(dy) < size * 0.12 ? span * 0.16 : -dy * 0.18;
    const first = {x: start.x + span * (0.42 + 0.12 * reach), y: start.y + sag * 0.40 - span * (0.12 + 0.22 * bend)};
    const second = {x: end.x - span * (0.38 - 0.11 * reach), y: end.y + sag * 0.40 + span * (0.18 - 0.20 * bend)};
    ctx.beginPath();
    if (!variation) {
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.moveTo(start.x, start.y);
        ctx.bezierCurveTo(first.x, first.y, second.x, second.y, end.x, end.y);
        ctx.stroke();
        return;
    }

    // The path stays pinned to the two ink anchors while its curve and pressure vary.
    const farEdge = [];
    const pressure = handwritingNoise(position, 7) * variation;
    const taper = handwritingNoise(position, 8) * variation;
    for (let i = 0; i <= 12; i++) {
        const t = i / 12, s = 1 - t;
        const a = s * s, b = 2 * s * t, c = t * t;
        const x = a * s * start.x + 3 * a * t * first.x + 3 * c * s * second.x + c * t * end.x;
        const y = a * s * start.y + 3 * a * t * first.y + 3 * c * s * second.y + c * t * end.y;
        const dx = a * (first.x - start.x) + b * (second.x - first.x) + c * (end.x - second.x);
        const dyStep = a * (first.y - start.y) + b * (second.y - first.y) + c * (end.y - second.y);
        const radius = width * 0.5 * (0.95 + 0.24 * pressure * b * 2 + 0.24 * taper * (t - 0.5));
        const norm = radius / Math.max(0.01, Math.hypot(dx, dyStep));
        const ox = -dyStep * norm, oy = dx * norm;
        if (i === 0) ctx.moveTo(x + ox, y + oy);
        else ctx.lineTo(x + ox, y + oy);
        farEdge.push({x: x - ox, y: y - oy});
    }
    for (let i = farEdge.length - 1; i >= 0; i--) ctx.lineTo(farEdge[i].x, farEdge[i].y);
    ctx.closePath();
    ctx.fill();
}

function tableNoise(seed, x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const ease = t => t * t * (3 - 2 * t);
    const mix = (a, b, t) => a + (b - a) * t;
    const value = (col, row) => {
        let n = Math.imul(col, 374761393) ^ Math.imul(row, 668265263) ^ seed;
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
    };
    const u = ease(x - ix), v = ease(y - iy);
    return mix(mix(value(ix, iy), value(ix + 1, iy), u),
        mix(value(ix, iy + 1), value(ix + 1, iy + 1), u), v);
}

function drawTableStroke(ctx, x, y, length, horizontal, seed, amplitude) {
    const samples = Math.max(1, Math.ceil(length / 0.9));
    const stroke = [];
    for (let i = 0; i <= samples; i++) {
        const along = length * i / samples;
        const px = x + (horizontal ? along : 0);
        const py = y + (horizontal ? 0 : along);
        // Both directions use the same deformation, so their intersections stay joined.
        const dx = amplitude * (0.72 * tableNoise(seed, px / 14, py / 23)
            + 0.28 * tableNoise(seed + 19, px / 5, py / 6));
        const dy = amplitude * (0.72 * tableNoise(seed + 37, px / 25, py / 11)
            + 0.28 * tableNoise(seed + 61, px / 7, py / 5));
        const pressure = tableNoise(seed + (horizontal ? 97 : 119), px / 8, py / 9);
        const radius = 0.11 + pressure * 0.032;
        stroke.push({x: px + dx, y: py + dy, radius});
    }
    ctx.beginPath();
    stroke.forEach((point, i) => {
        const sx = point.x - (horizontal ? 0 : point.radius);
        const sy = point.y - (horizontal ? point.radius : 0);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
    });
    for (let i = stroke.length - 1; i >= 0; i--) {
        const point = stroke[i];
        ctx.lineTo(point.x + (horizontal ? 0 : point.radius), point.y + (horizontal ? point.radius : 0));
    }
    ctx.closePath();
    ctx.fill();
}

const notebookMargin = 20;

function paperRuling(width, height, grid, pitch, mirrored, bounds) {
    const {left, top, right, bottom} = bounds || {left: 5, top: 15, right: width - 5, bottom: height - 10};
    const rules = [];
    const step = grid === "square" ? 5 : pitch;
    for (let y = snapUp(top, 15, step); y < (bounds ? bottom : height - 7); y += step) {
        rules.push([left, y, right, y]);
    }
    if (grid === "square") {
        for (let x = snapUp(left, 5, 5); x <= right; x += 5) {
            rules.push([x, top, x, bottom]);
        }
    }
    const marginLine = mirrored ? notebookMargin : width - notebookMargin;
    return {rules, margin: [[marginLine, top, marginLine, bottom]]};
}

function drawPaper(ctx, width, height, grid, pitch, mirrored) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    if (grid === "none") return;
    const {rules, margin} = paperRuling(width, height, grid, pitch, mirrored);
    ctx.lineWidth = 0.15;
    for (const [segments, color] of [[rules, "#bbcce3"], [margin, "#cf8891"]]) {
        ctx.strokeStyle = color;
        ctx.beginPath();
        for (const [x0, y0, x1, y1] of segments) {
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
        }
        ctx.stroke();
    }
}

function makeRussianHyphenator(dictionary) {
    const contents = dictionary.replace(/%[^\r\n]*/gu, "");
    const patternBlock = contents.match(/\\patterns\s*\{([^}]+)\}/u);
    if (!patternBlock) throw new Error("Missing hyphenation patterns");
    const patterns = new Map();
    let maxLength = 0;
    for (const pattern of patternBlock[1].trim().split(/\s+/u)) {
        const letters = pattern.replace(/\d/gu, "");
        const weights = Array(letters.length + 1).fill(0);
        let index = 0;
        for (const char of pattern) {
            if (/\d/u.test(char)) weights[index] = Number(char);
            else index++;
        }
        patterns.set(letters, weights);
        maxLength = Math.max(maxLength, letters.length);
    }
    const exceptions = new Map();
    const exceptionBlock = contents.match(/\\hyphenation\s*\{([^}]+)\}/u);
    for (const entry of exceptionBlock?.[1].trim().split(/\s+/u) || []) {
        const parts = entry.split("-");
        let offset = 0;
        exceptions.set(parts.join(""), parts.slice(0, -1).map(part => offset += part.length));
    }
    const cache = new Map();
    return word => {
        const plain = word.toLowerCase();
        if (cache.has(plain)) return cache.get(plain);
        let positions = exceptions.get(plain);
        if (!positions) {
            const key = `.${plain}.`;
            const weights = new Uint8Array(key.length + 1);
            for (let start = 0; start < key.length; start++) {
                for (let end = start + 1; end <= Math.min(key.length, start + maxLength); end++) {
                    const pattern = patterns.get(key.slice(start, end));
                    if (!pattern) continue;
                    pattern.forEach((weight, i) => {
                        weights[start + i] = Math.max(weights[start + i], weight);
                    });
                }
            }
            positions = Array.from({length: Math.max(0, plain.length - 3)}, (_, i) => i + 2)
                .filter(i => weights[i + 1] % 2);
        }
        positions = positions.filter(i => i >= 2 && i <= plain.length - 2);
        if (cache.size >= 3000) cache.clear();
        cache.set(plain, positions);
        return positions;
    };
}

function tokenBreaks(token, hyphenate) {
    if (!hyphenate || /[^А-Яа-яЁё\p{P}]/u.test(token) || /[@/_]/u.test(token)) return [];
    const cuts = [];
    for (const word of token.matchAll(/[А-Яа-яЁё]+/gu)) {
        const start = Array.from(token.slice(0, word.index)).length;
        for (const cut of hyphenate(word[0])) cuts.push({index: start + cut, hyphen: true});
        const end = word.index + word[0].length;
        if (/^[-‐][А-Яа-яЁё]/u.test(token.slice(end))) {
            cuts.push({index: start + word[0].length + 1, hyphen: false});
        }
    }
    return cuts;
}

const rightToLeftScript = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;
const unspacedScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

function placeLineUnits(line, limit, direction) {
    const content = line.text + (line.hyphen ? "-" : "");
    const units = line.units.slice();
    if (line.hyphen) {
        const end = line.stops.at(-1).index;
        units.push({text: "-", start: end, end, width: line.hyphen});
    }
    line.width = line.stops.at(-1).x + (line.hyphen || 0);
    line.align = direction === "rtl" ? Math.max(0, limit - line.width) : 0;
    line.direction = direction;
    if (!rightToLeftScript.test(content) && !line.align) {
        line.units = units;
        return;
    }
    line.bidi = true;
    const embeddings = bidi.getEmbeddingLevels(content, direction);
    const owners = [];
    for (const [unitIndex, unit] of units.entries()) {
        for (let i = 0; i < unit.text.length; i++) owners.push(unitIndex);
    }
    let x = 0;
    let logicalIndex = 0;
    const levels = units.map(unit => {
        const level = embeddings.levels[logicalIndex] || 0;
        logicalIndex += unit.text.length;
        return level;
    });
    const positions = new Map();
    line.units = Array.from(new Set(bidi.getReorderedIndices(content, embeddings).map(index => owners[index])),
        id => {
            const unit = units[id];
            const right = x + unit.width;
            const rtl = levels[id] % 2 === 1;
            if (unit.start !== unit.end) {
                if (!positions.has(unit.start)) positions.set(unit.start, line.align + (rtl ? right : x));
                if (!positions.has(unit.end)) positions.set(unit.end, line.align + (rtl ? x : right));
            }
            const mirrored = rtl && unit.text.length === 1 ? bidi.getMirroredCharacter(unit.text) : null;
            const ordered = {...unit, text: mirrored || unit.text, rtl, visualX: line.align + x};
            x = right;
            return ordered;
        });
    for (const stop of line.stops) stop.x = positions.get(stop.index) ?? line.align;
}

function wrapText(text, measure, lineLimit, hyphenate) {
    const lines = [];
    let index = 0;
    let line = {text: "", stops: [{index, x: 0}], units: []};
    let paragraph = 0;
    const directions = text.split("\n").map(value => rightToLeftScript.test(value) &&
        bidi.getEmbeddingLevels(value).paragraphs[0]?.level % 2 ? "rtl" : "ltr");
    const width = () => line.stops.at(-1).x;
    const limit = () => lineLimit(lines.length);
    function nextLine(newParagraph = false) {
        placeLineUnits(line, limit(), directions[paragraph]);
        lines.push(line);
        if (newParagraph) paragraph++;
        line = {text: "", stops: [{index, x: 0}], units: []};
    }
    function append(char, advance) {
        line.units.push({text: char, start: index, end: index + char.length, width: advance});
        index += char.length;
        line.text += char;
        line.stops.push({index, x: width() + advance});
    }
    const tokens = (text.match(/\n|[^\S\n]+|\S+/gu) || []).flatMap(token => unspacedScript.test(token)
        ? Array.from(wordSegments.segment(token), item => item.segment) : [token]);
    for (const token of tokens) {
        if (token === "\n") {
            index++;
            nextLine(true);
            continue;
        }
        const chars = handwritingUnits(token);
        if (!/\S/u.test(token)) {
            for (const char of chars) append(char, Math.min(measure(char), Math.max(0, limit() - width())));
            continue;
        }
        const advances = chars.map(measure);
        const prefix = [0];
        for (const advance of advances) prefix.push(prefix.at(-1) + advance);
        let offset = 0;
        let cuts;
        while (offset < chars.length) {
            const available = limit() - width();
            let end = chars.length;
            let hyphen = false;
            if (prefix.at(-1) - prefix[offset] > available) {
                cuts ??= tokenBreaks(token, hyphenate);
                const cut = cuts.findLast(item => item.index >= offset + 2 &&
                    prefix[item.index] - prefix[offset] + (item.hyphen ? measure("-") : 0) <= available);
                if (cut) {
                    end = cut.index;
                    hyphen = cut.hyphen;
                } else if (line.text && width() > 0) {
                    nextLine();
                    continue;
                } else {
                    // Keep oversized identifiers and other unbreakable runs on the sheet.
                    end = offset + 1;
                    while (end < chars.length && prefix[end + 1] - prefix[offset] <= available) end++;
                }
            }
            for (; offset < end; offset++) append(chars[offset], Math.min(advances[offset], Math.max(0, limit() - width())));
            if (offset < chars.length) {
                if (hyphen) line.hyphen = measure("-");
                nextLine();
            }
        }
    }
    placeLineUnits(line, limit(), directions[paragraph]);
    lines.push(line);
    return lines;
}

function offsetLine(line, offset, x = 0, fit = 1) {
    line.stops = line.stops.map(stop => ({index: offset + stop.index, x: x + stop.x * fit}));
    for (const unit of line.units) {
        unit.start += offset;
        unit.end += offset;
        if (line.bidi) {
            unit.selectionX = x + unit.visualX * fit;
            unit.selectionWidth = unit.width * fit;
        }
    }
}

function layoutDocument(text, measure, lineLimit, hyphenate, tableWidth) {
    if (!text.includes("\t")) return wrapText(text, measure, lineLimit, hyphenate);
    const lines = [];
    const source = text.split("\n");
    let offset = 0;
    for (let start = 0; start < source.length;) {
        const isTable = source[start].includes("\t");
        let end = start + 1;
        while (end < source.length && source[end].includes("\t") === isTable) end++;
        const rows = source.slice(start, end);
        if (isTable) {
            for (const line of layoutTable(rows, offset, measure, hyphenate, tableWidth)) lines.push(line);
        } else {
            const first = lines.length;
            for (const line of wrapText(rows.join("\n"), measure, i => lineLimit(first + i), hyphenate)) {
                offsetLine(line, offset);
                lines.push(line);
            }
        }
        offset += rows.reduce((sum, row) => sum + row.length + 1, 0);
        start = end;
    }
    return lines;
}

function layoutTable(source, offset, measure, hyphenate, width) {
    const rows = source.map(row => row.split("\t"));
    const count = rows.reduce((max, row) => Math.max(max, row.length), 0);
    const ideal = Array(count).fill(0);
    for (const row of rows) {
        row.forEach((cell, i) => {
            const size = handwritingUnits(cell).reduce((sum, char) => sum + measure(char), 0);
            ideal[i] = Math.max(ideal[i], size);
        });
    }
    const minimum = Math.min(9, width / count);
    const weights = ideal.map(value => Math.sqrt(Math.min(width, value)));
    const total = weights.reduce((sum, value) => sum + value, 0);
    const edges = [0];
    for (const weight of weights) {
        edges.push(edges.at(-1) + minimum + (width - minimum * count) * (total ? weight / total : 1 / count));
    }
    edges[count] = width;
    const result = [];
    rows.forEach((row, rowIndex) => {
        let sourceIndex = offset;
        const columns = row.map((text, i) => {
            const left = edges[i], right = edges[i + 1];
            const padding = Math.min(1.5, (right - left) / 6);
            const x = left + padding, available = right - left - 2 * padding;
            // A cell paragraph occupies one source position without ending the TSV row.
            const fragments = wrapText(text.replace(/\u2028/gu, "\n"), measure, () => available, hyphenate);
            for (const fragment of fragments) {
                const actual = fragment.width;
                const fit = actual > available ? available / actual : 1;
                offsetLine(fragment, sourceIndex, x, fit);
                Object.assign(fragment, {left, right, x, fit});
            }
            sourceIndex += text.length + 1;
            return fragments;
        });
        offset += source[rowIndex].length + 1;
        const height = columns.reduce((max, column) => Math.max(max, column.length), 0);
        for (let i = 0; i < height; i++) {
            const cells = columns.flatMap(column => column[i] ? [column[i]] : []);
            result.push({
                cells, stops: cells.flatMap(cell => cell.stops),
                border: {edges, top: i === 0, bottom: i === height - 1}
            });
        }
    });
    return result;
}

function visualParts(line) {
    return line.cells || [line];
}

let russianHyphenation;
async function loadHyphenation() {
    try {
        const response = await fetch("/hyphenation/hyph-ru.tex");
        if (!response.ok) throw new Error(response.status);
        russianHyphenation = makeRussianHyphenator(await response.text());
        scheduleRender();
    } catch {
        setUiMessage(byId("hyphenation-status"), "Словарь переносов недоступен. Перезапустите Scriptor.");
    }
}

function snapUp(value, origin, step) {
    return origin + Math.ceil((value - origin) / step) * step;
}

function documentLayout(width, height, grid, size, skew) {
    const requested = settingsNumber("pitch");
    const snap = byId("snap-grid").checked && grid !== "none";
    const pitch = snap && grid === "square" ? Math.ceil(requested / 5) * 5 : requested;
    const ascent = size * 1.3;
    const descent = size * 0.36;
    const spread = byId("spread").checked;
    const inner = settingsNumber("margin-left");
    const outer = settingsNumber("margin-right");
    const offsetX = settingsNumber("offset-x");
    const margins = spread ? [[inner, outer], [outer, inner]] : [[inner, outer]];
    const pageWidths = margins.map(([left, right]) => {
        const start = left + Math.max(0, -skew) * ascent;
        const x = snap && grid === "square" ? snapUp(Math.max(start, 5), 5, 5) : start;
        const end = width - right - Math.max(0, skew) * ascent;
        return {x: x + offsetX, lineWidth: Math.max(1, end - x)};
    });
    const top = settingsNumber("margin-top") + ascent;
    const y = snap ? snapUp(Math.max(top, 15), 15, grid === "square" ? 5 : pitch) : top;
    const marginBottom = height - settingsNumber("margin-bottom") - descent;
    const bottom = snap ? Math.min(marginBottom, height - 7.001) : marginBottom;
    byId("pitch-status").textContent = pitch === requested ? "" : t("Шаг по клеткам: {pitch} мм.", {pitch});
    return {
        width, height, pitch, ascent, descent, snap, spread,
        pageWidths, y: y + settingsNumber("offset-y"),
        perPage: Math.max(1, Math.floor((bottom - y) / pitch) + 1)
    };
}

function pageMargins(layout, page) {
    return layout.pageWidths[page % layout.pageWidths.length];
}

function buildPageLayout() {
    const a4 = byId("size").value === "A4";
    const width = a4 ? 210 : 148;
    const height = a4 ? 297 : 210;
    const grid = byId("grid").value;
    const size = settingsNumber("letters");
    const slant = settingsNumber("slant");
    const variation = settingsNumber("ink-variation") / 100;
    const skew = Math.tan(slant * Math.PI / 180);
    const color = byId("ink").value;
    const table = tintGlyphs(color);
    const joinLetters = byId("join-letters").checked;
    const metrics = canvasOf(1, 1).getContext("2d");
    const font = `${size * 1.6}px ${defaultFont}`;
    metrics.font = font;
    const scale = size / 32;
    const widths = new Map();
    function measure(unit) {
        const char = unit.normalize("NFC");
        if (!widths.has(char)) {
            const glyph = table.get(char)?.[0];
            widths.set(char, glyph ? glyph.image.width * scale + size * 0.10 : metrics.measureText(char).width);
        }
        return widths.get(char);
    }
    const layout = documentLayout(width, height, grid, size, skew);
    const {pitch, perPage} = layout;
    const hyphenate = byId("hyphenate").checked ? russianHyphenation : null;
    const lines = layoutDocument(byId("text").value, measure,
        row => pageMargins(layout, Math.floor(row / perPage)).lineWidth, hyphenate,
        Math.min(...layout.pageWidths.map(page => page.lineWidth)));
    const count = Math.ceil(lines.length / perPage);
    function drawPageInk(ctx, pageLines, startX, baselines, snap, seedStart) {
        const lastVariantByChar = new Map();
        const lastDeformByChar = new Map();
        function drawPart(line, row, lower, upper) {
            ctx.save();
            if (line.right !== undefined) {
                ctx.beginPath();
                ctx.rect(startX + line.left, upper, line.right - line.left, lower - upper);
                ctx.clip();
                const y = baselines[row];
                const verticalFit = Math.min(1, (y - upper) / layout.ascent, (lower - y) / layout.descent);
                ctx.translate(0, y * (1 - verticalFit));
                ctx.scale(1, verticalFit);
            }
            const rowSeed = seedStart + row * 131 + 1;
            const lineMarginJitter = variation > 0 && line.right === undefined && !line.align
                ? 0.35 * variation * handwritingNoise(rowSeed, 21) : 0;
            const lineWavePhase = handwritingNoise(rowSeed, 22) * Math.PI * 2;
            const lineWaveAmp = variation > 0 ? (snap ? 0.06 : 0.22) * variation : 0;
            ctx.translate(startX + (line.x || 0) + lineMarginJitter + line.align * (line.fit || 1), 0);
            ctx.scale(line.fit || 1, 1);
            let x = 0;
            let previous = null;
            let wordSeed = -1;
            let wordSlant = 0, wordScale = 1, wordRise = 0, wordAlpha = 1;
            for (const unit of line.units) {
                const char = unit.text.normalize("NFC");
                const isLetter = /\p{L}/u.test(char);
                if (isLetter && wordSeed < 0) {
                    wordSeed = unit.start;
                    wordSlant = variation > 0 ? 1.8 * variation * handwritingNoise(wordSeed, 31) : 0;
                    wordScale = variation > 0 ? 1 + 0.03 * variation * handwritingNoise(wordSeed, 32) : 1;
                    wordRise = variation > 0 && !snap ? 0.18 * variation * handwritingNoise(wordSeed, 33) : 0;
                    wordAlpha = variation > 0 ? 1 - Math.max(0, handwritingNoise(wordSeed, 34)) * 0.08 * variation : 1;
                } else if (!isLetter && !/[\p{M}\p{N}]/u.test(char)) {
                    wordSeed = -1;
                    wordSlant = 0;
                    wordScale = 1;
                    wordRise = 0;
                    wordAlpha = 1;
                }

                const variants = table.get(char);
                let glyph;
                if (variants?.length) {
                    if (variation === 0 || variants.length === 1) {
                        glyph = variants[0];
                    } else {
                        let idx = Math.abs(Math.floor(handwritingNoise(unit.start, 13) * 1e6)) % variants.length;
                        if (lastVariantByChar.get(char) === idx) idx = (idx + 1) % variants.length;
                        lastVariantByChar.set(char, idx);
                        glyph = variants[idx];
                    }
                }
                const width = measure(char);
                const xFit = width && unit.width < width ? unit.width / width : 1;
                const strength = isLetter ? variation * (glyph ? 1 : 0.6) : 0;
                const position = unit.start;
                const widthChange = 0.13 * strength * handwritingNoise(position, 1);
                const heightChange = 0.16 * strength * handwritingNoise(position, 2);
                const slantChange = 5.8 * strength * handwritingNoise(position, 3);
                const charRise = snap ? 0 : Math.min(0.24, size * 0.045) * strength * handwritingNoise(position, 4);
                const waveRise = lineWaveAmp ? Math.sin(x * 0.05 + lineWavePhase) * lineWaveAmp : 0;
                const rise = strength > 0 ? wordRise + charRise + waveRise : 0;
                const pivot = Math.min(width * 0.45, size);
                const body = glyph ? Math.max(1, Math.min(glyph.image.height, glyph.image.height - glyph.bottom)) : 1;
                let variantId = 0;
                if (glyph && strength > 0) {
                    variantId = (Math.imul(position + 1, 2654435761) >>> 0) % 16;
                    if (lastDeformByChar.get(char) === variantId) variantId = (variantId + 1) % 16;
                    lastDeformByChar.set(char, variantId);
                }
                const params = glyph ? deformParams(glyph, body, variantId, strength) : null;
                const transform = new DOMMatrix()
                    .translateSelf(x + pivot * xFit, baselines[row] + rise)
                    .skewXSelf(-slant + wordSlant + slantChange)
                    .scaleSelf(xFit * wordScale * (1 + widthChange), wordScale * (1 + heightChange))
                    .translateSelf(-pivot, 0);
                const anchors = joinLetters && glyph && isLetter ? glyphConnections(char, glyph) : null;
                const locate = anchor => {
                    if (!anchor) return null;
                    const y = anchor.y * scale;
                    const nominal = {x: x + anchor.x * scale * xFit - skew * y, y: baselines[row] + y};
                    const {dx, dy} = deformPoint(anchor.x, anchor.y, glyph.image.width, body, params);
                    const point = transform.transformPoint({x: (anchor.x + dx) * scale, y: (anchor.y + dy) * scale});
                    return {nominal, point};
                };
                const script = /\p{Script=Cyrillic}/u.test(char) ? "Cyrl" : /\p{Script=Latin}/u.test(char)
                    ? "Latn" : /\p{Script=Greek}/u.test(char) ? "Grek" : null;
                if (script && anchors && /^\p{Ll}$/u.test(char) && previous?.script === script) {
                    drawConnection(ctx, previous, {entry: locate(anchors.entry), thickness: anchors.thickness},
                        size, scale, variation, position);
                }
                previous = anchors && script ? {exit: locate(anchors.exit), thickness: anchors.thickness, script} : null;
                ctx.save();
                ctx.transform(transform.a, transform.b, transform.c, transform.d, transform.e, transform.f);
                if (wordAlpha !== 1) ctx.globalAlpha *= wordAlpha;
                if (glyph) {
                    const variationKey = Math.round(strength * 20);
                    const {image, padX, padY} = deformGlyph(glyph, body, variantId, params, color, variationKey);
                    const h = image.height * scale;
                    ctx.drawImage(image, -padX * scale, (glyph.bottom + padY) * scale - h, image.width * scale, h);
                } else {
                    ctx.textAlign = "left";
                    ctx.direction = unit.rtl && char.length > 1 ? "rtl" : "ltr";
                    ctx.fillText(char, 0, 0);
                }
                ctx.restore();
                x += unit.width;
            }
            ctx.restore();
        }

        ctx.font = font;
        ctx.fillStyle = color;
        ctx.strokeStyle = color;
        pageLines.forEach((line, row) => {
            if (!line.border) {
                drawPart(line, row);
                return;
            }
            const {edges, top, bottom} = line.border;
            const previousGap = row ? baselines[row] - baselines[row - 1] : pitch;
            const nextGap = row + 1 < pageLines.length ? baselines[row + 1] - baselines[row] : pitch;
            const upper = baselines[row] - Math.min(layout.ascent, previousGap * 0.72);
            const lower = pageLines[row + 1]?.border
                ? baselines[row + 1] - Math.min(layout.ascent, nextGap * 0.72)
                : baselines[row] + Math.min(layout.descent, nextGap * 0.28);
            for (const part of line.cells) drawPart(part, row, lower, upper);
            const narrowest = edges.slice(1).reduce((min, edge, i) => Math.min(min, edge - edges[i]), Infinity);
            const amplitude = Math.min(0.52, narrowest / 6);
            const inset = Math.min(amplitude + 0.15, narrowest / 4);
            const leftEdge = startX + inset;
            const rightEdge = startX + edges.at(-1) - inset;
            const seed = Math.imul(seedStart + 7, 2654435761);
            edges.forEach((edge, i) => {
                const x = i === 0 ? leftEdge : i === edges.length - 1 ? rightEdge : startX + edge;
                drawTableStroke(ctx, x, upper, lower - upper, false, seed, amplitude);
            });
            if (row === 0 || (top && !pageLines[row - 1]?.border)) {
                drawTableStroke(ctx, leftEdge, upper, rightEdge - leftEdge, true, seed, amplitude);
            }
            if (bottom || row === pageLines.length - 1) {
                drawTableStroke(ctx, leftEdge, lower, rightEdge - leftEdge, true, seed, amplitude);
            }
        });
    }
    const baselines = Array.from({length: perPage}, (_, row) => layout.y + row * pitch);
    const sourceRows = lines.flatMap((line, row) => visualParts(line).map(part => ({
        row, start: part.stops[0].index
    }))).sort((a, b) => a.start - b.start);
    return {
        ...layout, lines, sourceRows, count, color, grid, baselines, variation, size, slant,
        text: byId("text").value, measure, hyphenate, drawPageInk,
        ink(pageLines, region, seed, density = resolution) {
            const canvas = canvasOf(width * density, height * density);
            const ctx = canvas.getContext("2d");
            ctx.scale(canvas.width / width, canvas.height / height);
            ctx.beginPath();
            ctx.rect(region.left, 0, region.right - region.left, height);
            ctx.clip();
            drawPageInk(ctx, pageLines, region.x, region.baselines, region.snap, seed);
            return canvas;
        }
    };
}

function render() {
    const layout = buildPageLayout();
    pageLayout = layout;
    const {width, height, grid, size, slant, color, variation, pitch, perPage, lines, baselines, count, drawPageInk} = layout;
    document.documentElement.style.setProperty("--paper-width", `${width}mm`);
    byId("ink-variation-value").textContent = new Intl.NumberFormat(currentLocale, {style: "percent"}).format(variation);
    const pages = byId("pages");
    pages.classList.toggle("spread", layout.spread);
    byId("margin-left-label").textContent = t(layout.spread ? "Внутреннее, мм" : "Слева, мм");
    byId("margin-right-label").textContent = t(layout.spread ? "Внешнее, мм" : "Справа, мм");
    while (pages.children.length > count) pages.lastElementChild.remove();
    for (let index = 0; index < lines.length; index += perPage) {
        const page = index / perPage;
        const startX = pageMargins(layout, page).x;
        const mirrored = layout.spread && page % 2 === 1;
        let paper = pages.children[page];
        if (!paper) {
            paper = document.createElement("div");
            paper.className = "paper";
            const overlay = document.createElement("div");
            overlay.className = "paper-overlay";
            paper.append(document.createElement("canvas"), overlay);
            pages.append(paper);
        }
        const canvas = paper.firstElementChild;
        const density = previewResolution(width, paper.clientWidth);
        const paintKey = JSON.stringify([width, height, density, grid, size, slant, color, startX, mirrored, layout.y, pitch,
            layout.snap, byId("join-letters").checked, variation, editSampleVersion,
            index, lines.slice(index, index + perPage).map(line => line.border
                ? [line.border, line.cells.map(cell => [cell.stops[0].index, cell.text, cell.hyphen,
                    cell.x, cell.fit, cell.direction, cell.align])]
                : [line.stops[0].index, line.text, line.hyphen, line.direction, line.align])]);
        if (paper.dataset.paint === paintKey) continue;
        paper.dataset.paint = paintKey;
        canvas.width = Math.round(width * density);
        canvas.height = Math.round(height * density);
        const ctx = canvas.getContext("2d");
        ctx.scale(canvas.width / width, canvas.height / height);
        drawPaper(ctx, width, height, grid, pitch, mirrored);
        drawPageInk(ctx, lines.slice(index, index + perPage), startX, baselines, layout.snap, index);
    }
    byId("page-count").textContent = t("Листов: {count}", {count});
    paintSelection();
}

function scheduleRender() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(render);
}

const editor = byId("text");
const sheets = byId("pages");
const documentControls = Array.from(document.querySelectorAll(
    "#editor-panel select, #editor-panel input:not([type=file])"));
const draftKey = "scriptor-document-v1";
let draftSaveTimer = 0;

function draftData() {
    const settings = Object.fromEntries(documentControls.map(control => [
        control.id, control.type === "checkbox" ? control.checked : control.value
    ]));
    return {text: editor.value, settings};
}

function saveDraft() {
    if (draftSaveTimer) {
        clearTimeout(draftSaveTimer);
        draftSaveTimer = 0;
    }
    try { localStorage.setItem(draftKey, JSON.stringify(draftData())); } catch {}
}

function scheduleSaveDraft() {
    clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(saveDraft, 300);
}

function paintSelection() {
    if (!pageLayout) return;
    const {lines, width, height, y, pitch, ascent, descent, perPage} = pageLayout;
    const overlays = Array.from(sheets.children, paper => paper.lastElementChild);
    overlays.forEach(overlay => overlay.replaceChildren());
    if (document.activeElement !== editor) return;
    const start = editor.selectionStart, end = editor.selectionEnd;
    const cursor = editor.selectionDirection === "backward" ? start : end;
    const row = rowAtIndex(cursor);

    function mark(rowIndex, left, size, className) {
        const page = Math.floor(rowIndex / perPage);
        const overlay = overlays[page];
        const x = pageMargins(pageLayout, page).x;
        const item = document.createElement("span");
        item.className = className;
        item.style.left = `${(x + left) / width * 100}%`;
        item.style.top = `${(y + (rowIndex % perPage) * pitch - ascent) / height * 100}%`;
        item.style.height = `${(ascent + descent) / height * 100}%`;
        if (size !== null) item.style.width = `${size / width * 100}%`;
        overlay.append(item);
        return item;
    }

    if (start !== end) {
        lines.forEach((line, i) => {
            for (const part of visualParts(line)) {
                const initial = part.stops[0].index;
                const final = part.stops.at(-1).index;
                if (end <= initial || start > final) continue;
                if (part.bidi) {
                    for (const unit of part.units) {
                        if (unit.end > start && unit.start < end) {
                            mark(i, unit.selectionX ?? unit.visualX, unit.selectionWidth ?? unit.width, "selection");
                        }
                    }
                    continue;
                }
                const left = stopFor(part, start).x;
                const right = stopFor(part, end).x;
                const separator = !line.cells && editor.value[final] === "\n";
                const extra = end > final ? (separator ? 1.4 : (part.hyphen || 0) * (part.fit || 1)) : 0;
                if (extra || right > left) mark(i, left, right - left + extra, "selection");
            }
        });
    }
    const marker = mark(row, stopFor(lines[row], cursor).x, null, "caret");
    const rect = marker.getBoundingClientRect();
    const desk = editor.parentElement.getBoundingClientRect();
    editor.style.left = `${rect.left - desk.left}px`;
    editor.style.top = `${rect.top - desk.top}px`;
    if (revealCaret && !editor.classList.contains("android-text")) {
        marker.scrollIntoView({block: "nearest", inline: "nearest"});
    }
    revealCaret = false;
}

function rowAtIndex(index, affinity = preferredRow) {
    const {lines, sourceRows} = pageLayout;
    const preferred = lines[affinity];
    if (preferred && visualParts(preferred).some(part =>
        part.stops[0].index <= index && part.stops.at(-1).index >= index)) {
        return affinity;
    }
    let low = 0, high = sourceRows.length - 1;
    while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (sourceRows[mid].start <= index) low = mid;
        else high = mid - 1;
    }
    return sourceRows[low].row;
}

function stopFor(line, index) {
    const part = line.cells?.find(cell => cell.stops[0].index <= index && cell.stops.at(-1).index >= index) || line;
    return part.stops.find(stop => stop.index >= index) || part.stops.at(-1);
}

function closestStop(line, x) {
    const part = line.cells?.find(cell => cell.left <= x && cell.right >= x) || line;
    const {stops} = part;
    if (part.bidi || part.cells?.some(cell => cell.bidi)) {
        return stops.reduce((closest, stop) =>
            Math.abs(stop.x - x) < Math.abs(closest.x - x) ? stop : closest);
    }
    return stops.find((stop, i) => !stops[i + 1] || x <= (stop.x + stops[i + 1].x) / 2);
}

function hitText(clientX, clientY, paper) {
    const {lines, width, height, y, pitch, perPage, ascent, descent} = pageLayout;
    const rect = paper.getBoundingClientRect();
    const page = Array.prototype.indexOf.call(sheets.children, paper);
    const x = pageMargins(pageLayout, page).x;
    const baselineOffset = (ascent - descent) / 2;
    const rowOnPage = Math.round(((clientY - rect.top) * height / rect.height - y + baselineOffset) / pitch);
    const row = Math.min(lines.length - 1, page * perPage + Math.min(perPage - 1, Math.max(0, rowOnPage)));
    return {row, index: closestStop(lines[row], (clientX - rect.left) * width / rect.width - x).index};
}

function setCaret(hit, anchor = hit.index) {
    preferredRow = hit.row;
    editor.setSelectionRange(Math.min(anchor, hit.index), Math.max(anchor, hit.index),
        anchor > hit.index ? "backward" : "forward");
    paintSelection();
}

function selectionAnchor() {
    return editor.selectionDirection === "backward" ? editor.selectionEnd : editor.selectionStart;
}

function readHtmlBlocks(root, readTable) {
    const paragraphs = [];
    const blocks = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|DD|DIV|DL|DT|FIGCAPTION|FIGURE|FOOTER|H[1-6]|HEADER|MAIN|P|PRE|SECTION|TR)$/u;
    let current = "";
    function finish() {
        const text = current.replace(/[\s\u200b]+/gu, " ").trim();
        if (text) paragraphs.push(text);
        current = "";
    }
    function visit(node) {
        if (node.nodeType === Node.TEXT_NODE) {
            current += node.data;
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const tag = node.tagName;
        if (/^(HEAD|META|LINK|STYLE|SCRIPT|TITLE|NOSCRIPT|SVG|TEMPLATE)$/u.test(tag)) return;
        if (tag === "BR") {
            finish();
            return;
        }
        if (tag === "TABLE" && readTable) {
            finish();
            const rows = readTable(node);
            if (rows.length) paragraphs.push(rows);
            return;
        }
        if (tag === "OL" || tag === "UL") {
            finish();
            const items = Array.from(node.children).filter(child => child.tagName === "LI");
            const direction = node.reversed ? -1 : 1;
            let number = node.hasAttribute("start") ? node.start : node.reversed ? items.length : 1;
            for (const item of items) {
                if (item.hasAttribute("value")) number = item.value;
                const text = readHtmlBlocks(item, readTable);
                if (text.length && typeof text[0] === "string") {
                    const marker = tag === "OL" ? `${number}. ` : "• ";
                    const alreadyNumbered = /^(?:\d+[.)]|[•·])\s/u.test(text[0]);
                    if (!alreadyNumbered) text[0] = marker + text[0];
                }
                for (const part of text) paragraphs.push(part);
                number += direction;
            }
            return;
        }
        const block = blocks.test(tag);
        if (block) finish();
        for (const child of node.childNodes) visit(child);
        if (block) finish();
    }
    for (const node of root.childNodes) visit(node);
    finish();
    return paragraphs;
}

function htmlTableRows(table) {
    const sourceRows = Array.from(table.rows);
    const rows = sourceRows.map(() => []);
    for (const [rowIndex, source] of sourceRows.entries()) {
        let col = 0;
        for (const cell of source.cells) {
            while (rows[rowIndex][col] !== undefined) col++;
            const text = readHtmlBlocks(cell).join("\u2028");
            const width = cell.colSpan;
            const height = cell.rowSpan || rows.length - rowIndex;
            for (let y = rowIndex; y < Math.min(rows.length, rowIndex + height); y++) {
                for (let x = col; x < col + width; x++) {
                    rows[y][x] = y === rowIndex && x === col ? text : "";
                }
            }
            col += width;
        }
    }
    const count = rows.reduce((max, row) => Math.max(max, row.length), 0);
    return rows.map(row => Array.from({length: count}, (_, i) => row[i] || "").join("\t"));
}

function htmlClipboardTables(html) {
    if (!/<table(?:\s|>)/iu.test(html)) return null;
    const template = document.createElement("template");
    const fragment = html.match(/<!--StartFragment-->([\s\S]*?)<!--EndFragment-->/iu);
    template.innerHTML = fragment && /<table(?:\s|>)/iu.test(fragment[1])
        ? fragment[1] : html.replace(/^Version:[^<]*/iu, "");
    const blocks = readHtmlBlocks(template.content, htmlTableRows);
    if (!blocks.some(block => Array.isArray(block) && block.some(row => row.includes("\t")))) return null;
    const lines = [];
    let previousTable = false;
    for (const block of blocks) {
        const table = Array.isArray(block);
        if (table) {
            if (previousTable) lines.push("");
            for (const row of block) lines.push(row);
        } else {
            lines.push(block);
        }
        previousTable = table;
    }
    return lines.join("\n");
}

function clipboardTable(html, plain) {
    const fromHtml = htmlClipboardTables(html);
    if (fromHtml !== null) return fromHtml;
    const clean = text => text.replace(/[\t\r\n]+/gu, " ").trim();
    const text = plain.replace(/\r\n?/gu, "\n").replace(/\n+$/u, "");
    if (text.includes("\t")) {
        // Clipboard TSV can quote cells that contain tabs or newlines.
        return text.replace(/(^|[\t\n])"((?:[^"]|"")*)"(?=[\t\n]|$)/gu,
            (_, separator, field) => separator + field.replace(/""/gu, '"').replace(/\t/gu, " ").replace(/\n/gu, "\u2028"));
    }
    const rows = text.trim().split("\n").map(line =>
        line.trim().replace(/^\||\|$/gu, "").split(/(?<!\\)\|/u).map(cell => clean(cell.replace(/\\\|/gu, "|"))));
    if (rows.length > 1 && rows[0].length > 1 &&
        rows.every(row => row.length === rows[0].length) &&
        rows[1].every(cell => /^:?-{3,}:?$/u.test(cell))) {
        return [rows[0], ...rows.slice(2)].map(row => row.join("\t")).join("\n");
    }
    return null;
}

editor.addEventListener("paste", event => {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const table = clipboardTable(clipboard.getData("text/html"), clipboard.getData("text/plain"));
    if (!table) return;
    event.preventDefault();
    const {value, selectionStart, selectionEnd} = editor;
    const prefix = selectionStart > 0 && value[selectionStart - 1] !== "\n" ? "\n" : "";
    const suffix = value[selectionEnd] === "\n" ? "" : "\n";
    const insertion = prefix + table + suffix;
    if (!document.execCommand("insertText", false, insertion)) {
        editor.setRangeText(insertion, selectionStart, selectionEnd, "end");
        editor.dispatchEvent(new Event("input", {bubbles: true}));
    }
});

sheets.addEventListener("pointerdown", event => {
    const paper = event.target.closest(".paper");
    if (!paper || event.button !== 0 || !pageLayout) return;
    event.preventDefault();
    const hit = hitText(event.clientX, event.clientY, paper);
    const anchor = event.shiftKey ? selectionAnchor() : hit.index;
    navigationX = undefined;
    editor.focus({preventScroll: true});
    setCaret(hit, anchor);
    if (event.pointerType === "mouse") {
        dragSelection = {id: event.pointerId, anchor};
        sheets.setPointerCapture(event.pointerId);
    }
});
sheets.addEventListener("pointermove", event => {
    if (event.pointerId !== dragSelection?.id) return;
    const paper = document.elementFromPoint(event.clientX, event.clientY)?.closest(".paper");
    if (!paper) return;
    setCaret(hitText(event.clientX, event.clientY, paper), dragSelection.anchor);
});
sheets.addEventListener("lostpointercapture", () => { dragSelection = null; });
sheets.addEventListener("dblclick", event => {
    const paper = event.target.closest(".paper");
    if (!paper) return;
    const hit = hitText(event.clientX, event.clientY, paper);
    const word = Array.from(editor.value.matchAll(/[\p{L}\p{N}]+/gu))
        .find(match => match.index <= hit.index && hit.index <= match.index + match[0].length);
    if (word) setCaret({row: hit.row, index: word.index + word[0].length}, word.index);
});

editor.addEventListener("keydown", event => {
    if (!pageLayout || event.isComposing) return;
    const vertical = event.key === "ArrowUp" || event.key === "ArrowDown";
    const boundary = event.key === "Home" || event.key === "End";
    if ((!vertical && !boundary) || event.ctrlKey || event.metaKey || event.altKey) {
        preferredRow = navigationX = undefined;
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) revealCaret = true;
        return;
    }
    event.preventDefault();
    const cursor = editor.selectionDirection === "backward" ? editor.selectionStart : editor.selectionEnd;
    const {lines} = pageLayout;
    const row = rowAtIndex(cursor);
    const anchor = event.shiftKey ? selectionAnchor() : undefined;
    revealCaret = true;
    if (boundary) {
        navigationX = undefined;
        const stop = event.key === "Home" ? lines[row].stops[0] : lines[row].stops.at(-1);
        setCaret({row, index: stop.index}, anchor);
    } else {
        navigationX ??= stopFor(lines[row], cursor).x;
        const next = Math.max(0, Math.min(lines.length - 1, row + (event.key === "ArrowUp" ? -1 : 1)));
        setCaret({row: next, index: closestStop(lines[next], navigationX).index}, anchor);
    }
});

function restoreDraft() {
    try {
        const saved = JSON.parse(localStorage.getItem(draftKey));
        if (!saved || typeof saved.text !== "string") return;
        editor.value = saved.text;
        for (const control of documentControls) {
            let value = saved.settings?.[control.id];
            if (control.id === "print-hole-mode" && value === "edge") value = "fold";
            if (control.id === "print-hole-count" && value === "1") value = "2";
            if (control.type === "checkbox" && typeof value === "boolean") control.checked = value;
            if (["number", "color"].includes(control.type) && typeof value === "string" && value !== "") {
                control.value = value;
            }
            if (control.type === "range") control.value = typeof value === "string" && value !== "" ? value : control.defaultValue;
            if (control.tagName === "SELECT" && Array.from(control.options).some(option => option.value === value)) {
                control.value = value;
            }
        }
    } catch {}
}

byId("backup-save").addEventListener("click", async () => {
    try {
        await downloadPhoto(new Blob([JSON.stringify({version: 2, draft: draftData(), library: packLibrary(library)})],
            {type: "application/json"}), "scriptor-backup.json");
    } catch {
        setUiMessage(byId("backup-status"), "Не удалось сохранить резервную копию.");
    }
});

byId("backup-open").addEventListener("change", async event => {
    const control = event.currentTarget;
    const file = control.files[0];
    if (!file) return;
    control.value = "";
    control.disabled = true;
    updateProfileDeleteButton();
    const status = byId("backup-status");
    try {
        if (file.size > 48 * 1024 * 1024) throw new Error("Файл копии слишком большой.");
        const data = JSON.parse(await file.text());
        const {version, draft} = data;
        if (![1, 2].includes(version) || typeof draft?.text !== "string" ||
            (version === 1 && !Array.isArray(data.sample))) {
            throw new Error("Выберите резервную копию Scriptor.");
        }
        const restored = await decodeLibrary(version === 1 ? initialLibrary(data.sample) : data.library);
        const previousDraft = localStorage.getItem(draftKey);
        try {
            localStorage.setItem(draftKey, JSON.stringify(draft));
            await writeProfileLibrary(restored);
        } catch (error) {
            if (previousDraft === null) localStorage.removeItem(draftKey);
            else localStorage.setItem(draftKey, previousDraft);
            throw error;
        }
        library = restored;
        restoreDraft();
        refreshProfiles();
        setUiMessage(status, "Черновик и библиотека почерков восстановлены.");
    } catch (error) {
        const key = error instanceof SyntaxError ? "Неверный формат резервной копии." : error.message;
        setUiMessage(status, uiText.has(key) ? key : "Не удалось восстановить копию.");
    } finally {
        control.disabled = false;
        updateProfileDeleteButton();
    }
});

editor.addEventListener("input", () => {
    preferredRow = navigationX = undefined;
    revealCaret = true;
    scheduleSaveDraft();
    scheduleRender();
});
editor.addEventListener("focus", paintSelection);
editor.addEventListener("blur", () => {
    if (draftSaveTimer) saveDraft();
    paintSelection();
});
document.addEventListener("selectionchange", paintSelection);
window.addEventListener("pagehide", () => {
    if (draftSaveTimer) saveDraft();
});
document.addEventListener("visibilitychange", () => {
    if (document.hidden && draftSaveTimer) saveDraft();
});
documentControls.forEach(control => control.addEventListener("input", () => {
    preferredRow = undefined;
    scheduleSaveDraft();
    scheduleRender();
}));

const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
function selectTab(tab, focus = false) {
    for (const item of tabs) {
        const selected = item === tab;
        item.setAttribute("aria-selected", selected);
        item.tabIndex = selected ? 0 : -1;
        byId(item.getAttribute("aria-controls")).hidden = !selected;
    }
    byId("print").hidden = tab.id !== "editor-tab";
    if (tab.id === "editor-tab") scheduleRender();
    if (tab.id === "sample-tab") renderSamplePreview();
    document.dispatchEvent(new CustomEvent("scriptor-tabchange", {detail: tab.id}));
    if (focus) tab.focus();
}

window.addEventListener("resize", () => {
    if (!byId("editor-panel").hidden) applyEditorZoom(editorZoom, false);
    if (!byId("sample-panel").hidden) renderSamplePreview();
});

tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", event => {
        const forward = document.documentElement.dir === "rtl" ? -1 : 1;
        const next = {
            ArrowLeft: (index + tabs.length - forward) % tabs.length,
            ArrowRight: (index + tabs.length + forward) % tabs.length,
            Home: 0,
            End: tabs.length - 1
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        selectTab(tabs[next], true);
    });
});
byId("open-sample").addEventListener("click", () => selectTab(byId("sample-tab"), true));
byId("sample-view").addEventListener("change", renderSamplePreview);
byId("sample-sheet").addEventListener("change", () => refreshProfiles());

byId("sample").addEventListener("change", async event => {
    const control = event.target;
    const file = control.files[0];
    if (!file || !libraryReady) return;
    control.value = "";
    const profile = selectedProfile();
    const spec = selectedSheet(profile);
    const notebook = byId("sample-source").value === "notebook";
    control.disabled = true;
    updateProfileDeleteButton();
    byId("sample-status").textContent = t("Выделяем знаки на снимке…");
    try {
        const image = await readImage(file);
        let next;
        try {
            next = notebook ? extractNotebookGlyphs(image, spec) : extractGlyphs(image, spec);
        } finally {
            image.close();
        }
        if (!next.size) throw new Error("Знаки не найдены. Проверьте обрезку и контраст снимка.");
        if (!library.profiles.includes(profile)) return;
        for (const char of spec.alphabet) profile.glyphs.delete(char);
        for (const [char, glyph] of next) profile.glyphs.set(char, glyph);
        profile.sample = profile.sample.filter(([char]) => !spec.alphabet.includes(char));
        profile.sample.push(...Array.from(next, ([char, glyph]) => [char, glyph.image.toDataURL(), glyph.bottom]));
        if (library.selected === profile.id) activateProfile(profile);
        else if (!activeProfiles().some(item => item.language === profile.language)) library.active.push(profile.id);
        refreshProfiles({saved: library.selected === profile.id});
        await persistProfiles();
    } catch (error) {
        byId("sample-status").textContent = t(error.message || "Не удалось открыть образец.");
    } finally {
        control.disabled = false;
        updateProfileDeleteButton();
    }
});

byId("sample-profile").addEventListener("change", async event => {
    const profile = library.profiles.find(item => item.id === event.target.value);
    if (!profile) return;
    setUiMessage(byId("profile-action-status"), "");
    byId("sample-sheet").value = "0";
    library.selected = profile.id;
    if (profile.glyphs.size && !activeProfiles().some(item => item.language === profile.language)) {
        activateProfile(profile);
    }
    refreshProfiles({saved: true});
    await persistProfiles();
});

byId("profile-active").addEventListener("change", async event => {
    const profile = selectedProfile();
    if (!libraryReady || !profile) return;
    setProfileActive(profile, event.target.checked);
    refreshProfiles();
    await persistProfiles();
});

function refreshLanguageOptions() {
    const field = byId("profile-language");
    const previous = field.value;
    field.replaceChildren(...Array.from(sampleLanguages, ([id, {label}]) => new Option(t(label), id)));
    if (sampleLanguages.has(previous)) field.value = previous;
}
refreshLanguageOptions();
byId("profile-use-document").addEventListener("click", () => {
    byId("profile-units").value = editor.value.replace(/\u2028/gu, "\n");
});
byId("profile-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!libraryReady) return;
    const language = byId("profile-language").value;
    const nameField = byId("profile-name");
    const used = new Set(library.profiles.filter(profile => profile.language === language).map(profile => profile.name));
    let sequence = used.size + 1;
    while (used.has(t("Образец {number}", {number: sequence}))) sequence++;
    const name = nameField.value.trim() || t("Образец {number}", {number: sequence});
    if (used.has(name)) {
        byId("sample-status").textContent = t("На этом языке уже есть образец с таким названием.");
        return;
    }
    const unitsField = byId("profile-units");
    const units = unitsField.value.trim() ? sampleUnits(unitsField.value) : undefined;
    if ((language === "custom" && !units?.length) ||
        (units && (!units.length || units.length > 2000 || units.some(unit => unit.length > 100)))) {
        byId("sample-status").textContent = t("Укажите текст с набором до 2000 знаков или слов длиной до 100 символов.");
        return;
    }
    const profile = {id: crypto.randomUUID(), name, language, units, sample: [], glyphs: new Map()};
    setUiMessage(byId("profile-action-status"), "");
    library.profiles.push(profile);
    activateProfile(profile);
    nameField.value = "";
    unitsField.value = "";
    byId("sample-sheet").value = "0";
    byId("sample-view").value = "example";
    refreshProfiles();
    await persistProfiles();
});

function libraryWithoutProfile(profile) {
    const profiles = library.profiles.filter(item => item !== profile);
    if (!profiles.length) {
        const blank = initialLibrary();
        blank.profiles[0].glyphs = new Map();
        return blank;
    }
    const active = library.active.filter(id => id !== profile.id);
    const sameLanguage = profiles.filter(item => item.language === profile.language && item.glyphs.size);
    const current = sameLanguage.find(item => active.includes(item.id));
    const replacement = current || sameLanguage[0];
    if (replacement && !current) {
        const index = library.active.indexOf(profile.id);
        active.splice(index < 0 ? active.length : index, 0, replacement.id);
    }
    const selected = replacement?.id || active[0] || profiles[0].id;
    return {profiles, active, selected};
}

const deleteDialog = byId("profile-delete-dialog");
const confirmDelete = byId("profile-delete-confirm");
const cancelDelete = byId("profile-delete-cancel");
let pendingDelete = null;
byId("clear").addEventListener("click", event => {
    if (event.currentTarget.disabled || deleteDialog.open) return;
    pendingDelete = selectedProfile();
    setUiMessage(byId("profile-action-status"), "");
    setUiMessage(byId("profile-delete-error"), "");
    setUiMessage(byId("profile-delete-title"), "Удалить образец «{name}»?", {name: profileLabel(pendingDelete)});
    deleteDialog.showModal();
});
cancelDelete.addEventListener("click", () => deleteDialog.close());
deleteDialog.addEventListener("cancel", event => {
    if (confirmDelete.disabled) event.preventDefault();
});
deleteDialog.addEventListener("close", () => {
    if (!deleteDialog.open) pendingDelete = null;
    if (byId("clear").disabled) byId("sample-profile").focus();
});
byId("profile-delete-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!deleteDialog.open || confirmDelete.disabled) return;
    if (!library.profiles.includes(pendingDelete)) {
        deleteDialog.close();
        return;
    }
    confirmDelete.disabled = cancelDelete.disabled = true;
    setUiMessage(byId("profile-delete-error"), "");
    const next = libraryWithoutProfile(pendingDelete);
    try {
        await writeProfileLibrary(next);
    } catch {
        setUiMessage(byId("profile-delete-error"), "Не удалось удалить образец.");
        return;
    } finally {
        confirmDelete.disabled = cancelDelete.disabled = false;
    }
    library = next;
    byId("sample-sheet").value = "0";
    refreshProfiles({saved: true});
    deleteDialog.close();
    setUiMessage(byId("profile-action-status"), "Образец удалён.");
});

const editorZoomSteps = [0.25, 0.33, 0.5, 0.75, 1, 1.25];
const editorZoomKey = "scriptor-editor-zoom";
let editorZoom = 1;
try {
    const savedZoom = Number(localStorage.getItem(editorZoomKey));
    if (Number.isFinite(savedZoom) && savedZoom >= 0.25 && savedZoom <= 1.25) {
        editorZoom = editorZoomSteps.reduce((best, step) =>
            Math.abs(step - savedZoom) < Math.abs(best - savedZoom) ? step : best);
    }
} catch {}

function editorGridLayout(zoom) {
    if (zoom >= 1.25) return {cols: 1, maxWidth: "100%"};
    if (zoom >= 1) return {cols: 1, maxWidth: "840px"};
    if (zoom >= 0.75) return window.innerWidth >= 1200 ? {cols: 2, maxWidth: "100%"} : {cols: 1, maxWidth: "640px"};
    if (zoom >= 0.5) return {cols: 2, maxWidth: "100%"};
    if (zoom >= 0.33) return {cols: 3, maxWidth: "100%"};
    return {cols: 4, maxWidth: "100%"};
}

function applyEditorZoom(next, persist = true) {
    editorZoom = editorZoomSteps.reduce((best, step) =>
        Math.abs(step - next) < Math.abs(best - next) ? step : best);
    const {cols, maxWidth} = editorGridLayout(editorZoom);
    sheets.style.setProperty("--editor-cols", String(cols));
    sheets.style.setProperty("--editor-max-width", maxWidth);
    sheets.classList.toggle("cols-2", cols === 2);
    byId("editor-zoom-reset").textContent = `${Math.round(editorZoom * 100)}%`;
    byId("editor-zoom-out").disabled = editorZoom <= editorZoomSteps[0];
    byId("editor-zoom-in").disabled = editorZoom >= editorZoomSteps.at(-1);
    if (persist) {
        try { localStorage.setItem(editorZoomKey, String(editorZoom)); } catch {}
    }
    scheduleRender();
}

function stepEditorZoom(delta) {
    const index = editorZoomSteps.indexOf(editorZoom);
    const next = editorZoomSteps[Math.max(0, Math.min(editorZoomSteps.length - 1, index + delta))];
    if (next !== editorZoom) applyEditorZoom(next);
}

byId("editor-zoom-out").addEventListener("click", () => stepEditorZoom(-1));
byId("editor-zoom-in").addEventListener("click", () => stepEditorZoom(1));
byId("editor-zoom-reset").addEventListener("click", () => applyEditorZoom(1));
byId("pages-stage").addEventListener("wheel", event => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    stepEditorZoom(event.deltaY < 0 ? 1 : -1);
}, {passive: false});
applyEditorZoom(editorZoom, false);

for (const id of ["backup-save", "backup-open"]) byId(id).disabled = true;
document.addEventListener("scriptor-languagechange", () => {
    refreshLanguageOptions();
    refreshProfiles();
});
restoreProfiles();
restoreDraft();
renderSamplePreview();
scheduleRender();
loadHyphenation();
