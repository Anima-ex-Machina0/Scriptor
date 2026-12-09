"use strict";

const printDialog = byId("print-dialog");

function printSettings() {
    const landscape = byId("print-orientation").value === "landscape";
    const a4 = byId("print-paper").value === "A4";
    const short = a4 ? 210 : 148;
    const long = a4 ? 297 : 210;
    const perSide = Number(byId("print-pages-per-side").value);
    const duplex = byId("print-duplex").checked;
    const faces = duplex ? byId("print-faces").value : "both";
    const holesAtFold = perSide === 2 && byId("print-hole-mode").value === "fold";
    return {
        width: landscape ? long : short, height: landscape ? short : long,
        landscape, perSide, duplex, faces, reverse: faces === "back" && byId("print-reverse").checked,
        holesAtFold, holeCount: byId("print-hole-count").value === "4" ? 4 : 2,
        inset: settingsNumber("print-hole-inset"), spacing: settingsNumber("print-hole-spacing")
    };
}

function syncPrintControls() {
    const settings = printSettings();
    const holes = byId("print-hole-mode");
    holes.querySelector('[value="fold"]').disabled = settings.perSide === 1;
    holes.value = settings.holesAtFold ? "fold" : "none";
    byId("print-hole-fields").hidden = !settings.holesAtFold;
    const spacing = byId("print-hole-spacing");
    byId("print-hole-inset").disabled = !settings.holesAtFold;
    spacing.disabled = !settings.holesAtFold;
    const slot = printPageSlot(settings, 0);
    spacing.max = Math.min(130, Math.floor(((settings.landscape ? slot.height : slot.width) - 12) /
        (settings.holeCount - 1)));
    if (!spacing.disabled && Number(spacing.value) > Number(spacing.max)) spacing.value = spacing.max;
    byId("print-duplex-fields").hidden = !settings.duplex;
    byId("print-reverse-field").hidden = settings.faces !== "back";
    const mode = settings.faces === "both"
        ? "Включите двустороннюю печать в диалоге принтера."
        : "Печатайте лицевые и оборотные стороны отдельными проходами.";
    const flip = settings.landscape ? "Переворот по короткому краю." : "Переворот по длинному краю.";
    const stack = settings.landscape
        ? "Уложите листы лицевой стороной вверх в порядке предпросмотра. После разрезания переверните левую стопку и положите её под правую."
        : "Уложите листы лицевой стороной вверх в порядке предпросмотра. После разрезания переверните верхнюю стопку и положите её под нижнюю.";
    const hints = settings.perSide === 2 ? [mode, flip, stack] : [mode, flip];
    byId("print-duplex-hint").textContent = settings.duplex ? hints.map(message => t(message)).join(" ") : "";
}

function cutAndStackSides(count, landscape) {
    const sheets = Math.ceil(count / 4);
    const sides = [];
    const page = (leaf, back) => {
        const index = leaf * 2 + Number(back);
        return index < count ? index : null;
    };
    for (let sheet = 0; sheet < sheets; sheet++) {
        // The right (or lower) pile is kept in sheet order. The other pile
        // is flipped after cutting, so its leaves are imposed in reverse.
        const first = sheet, flipped = 2 * sheets - 1 - sheet;
        const front = [page(flipped, true), page(first, false)];
        const back = [page(flipped, false), page(first, true)];
        // A short-edge landscape flip swaps the left and right halves.
        sides.push({pages: front, back: false}, {pages: landscape ? back.reverse() : back, back: true});
    }
    return sides;
}

function printSheetSides(layout, settings) {
    if (settings.duplex && settings.perSide === 2) return cutAndStackSides(layout.count, settings.landscape);
    const leading = layout.spread && settings.landscape && settings.perSide === 2 ? 1 : 0;
    const sides = [];
    for (let i = -leading; i < layout.count; i += settings.perSide) {
        const pages = Array.from({length: settings.perSide}, (_, offset) => {
            const page = i + offset;
            return page >= 0 && page < layout.count ? page : null;
        });
        sides.push({pages, back: settings.duplex && sides.length % 2 === 1});
    }
    if (settings.duplex && sides.length % 2) sides.push({pages: [], back: true});
    return sides;
}

function printPass(sides, settings) {
    if (settings.faces === "both") return sides;
    const pass = sides.filter(side => side.back === (settings.faces === "back"));
    return settings.reverse ? pass.reverse() : pass;
}

function printPageSlot(settings, index) {
    const {width, height, perSide, landscape} = settings;
    const across = landscape ? perSide : 1;
    const down = landscape ? 1 : perSide;
    const slotWidth = width / across, slotHeight = height / down;
    return {x: index % across * slotWidth, y: Math.floor(index / across) * slotHeight,
        width: slotWidth, height: slotHeight};
}

function printHoleEdge(settings, index) {
    if (!settings.holesAtFold) return null;
    if (settings.landscape) return index === 0 ? "right" : "left";
    return index === 0 ? "bottom" : "top";
}

function printHolePositions(slot, edge, {inset, spacing, holeCount}) {
    if (!edge) return [];
    const vertical = edge === "left" || edge === "right";
    const gap = Math.min(spacing, ((vertical ? slot.height : slot.width) - 12) / (holeCount - 1));
    const offsets = Array.from({length: holeCount}, (_, index) => (index - (holeCount - 1) / 2) * gap);
    if (vertical) {
        const x = slot.x + (edge === "left" ? inset : slot.width - inset);
        return offsets.map(offset => ({x, y: slot.y + slot.height / 2 + offset}));
    }
    const y = slot.y + (edge === "top" ? inset : slot.height - inset);
    return offsets.map(offset => ({x: slot.x + slot.width / 2 + offset, y}));
}

function printContentPlacement(slot, {width, height}) {
    const scale = Math.min(slot.width / width, slot.height / height);
    return {scale, x: (slot.width - width * scale) / 2, y: (slot.height - height * scale) / 2};
}

function printVector(tag, attrs) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
    return element;
}

function renderPrintPage(layout, page, slot, redAtLeft, marks) {
    const {width, height, grid, pitch, perPage, snap, baselines} = layout;
    const {scale, x, y} = printContentPlacement(slot, layout);
    const bounds = {
        left: -x / scale, top: -y / scale, right: (slot.width - x) / scale, bottom: (slot.height - y) / scale
    };
    const printed = printVector("svg", {
        viewBox: `${bounds.left} ${bounds.top} ${slot.width / scale} ${slot.height / scale}`,
        preserveAspectRatio: "none"
    });
    Object.assign(printed.style, {
        left: `${slot.x}mm`, top: `${slot.y}mm`, width: `${slot.width}mm`, height: `${slot.height}mm`
    });
    if (grid !== "none") {
        const {rules, margin} = paperRuling(width, height, grid, pitch, redAtLeft, bounds);
        for (const [segments, color] of [[rules, "#bbcce3"], [margin, "#cf8891"]]) {
            printed.append(printVector("path", {
                d: segments.map(([x0, y0, x1, y1]) => `M${x0} ${y0}L${x1} ${y1}`).join(" "),
                fill: "none", stroke: color, "stroke-width": 0.15
            }));
        }
    }
    for (const mark of marks) {
        printed.append(printVector("circle", {
            class: "print-hole",
            cx: bounds.left + (mark.x - slot.x) / scale,
            cy: bounds.top + (mark.y - slot.y) / scale,
            r: 1.25 / scale, fill: "none", stroke: "#444", "stroke-width": 0.2 / scale
        }));
    }
    if (page !== null) {
        const start = page * perPage;
        const ink = layout.ink(layout.lines.slice(start, start + perPage),
            {left: 0, right: width, x: pageMargins(layout, page).x, baselines, snap}, start);
        // Keep the painted canvas in the print tree. An SVG image loaded in
        // beforeprint may still be decoding when WebView2 captures the preview.
        const lettering = printVector("foreignObject", {width, height});
        ink.className = "print-lettering";
        lettering.append(ink);
        printed.append(lettering);
    }
    return printed;
}

function printCutLine({width, height, landscape}) {
    const guide = printVector("svg", {viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "none"});
    guide.classList.add("print-cut-line");
    const endpoints = landscape
        ? {x1: width / 2, x2: width / 2, y1: 0, y2: height}
        : {x1: 0, x2: width, y1: height / 2, y2: height / 2};
    guide.append(printVector("line", {...endpoints, stroke: "#b3b6b8", "stroke-width": 0.15,
        "stroke-dasharray": "2 1.5"}));
    return guide;
}

function prepareDocumentPrint() {
    const settings = printSettings();
    const layout = buildPageLayout();
    const sides = printSheetSides(layout, settings);
    const sheets = printPass(sides, settings).map(({pages}) => {
        const sheet = document.createElement("div");
        sheet.className = "print-sheet";
        sheet.style.width = `${settings.width}mm`;
        sheet.style.height = `${settings.height}mm`;
        pages.forEach((page, index) => {
            const slot = printPageSlot(settings, index);
            const edge = printHoleEdge(settings, index);
            const redAtLeft = layout.spread && (page === null ? index === 0 : page % 2 === 1);
            sheet.append(renderPrintPage(layout, page, slot, redAtLeft, printHolePositions(slot, edge, settings)));
        });
        if (settings.perSide === 2 && pages.length) sheet.append(printCutLine(settings));
        return sheet;
    });
    byId("print-output").replaceChildren(...sheets);
    printSize(settings.width, settings.height);
    document.body.classList.add("document-print");
}

byId("print").addEventListener("click", () => {
    syncPrintControls();
    printDialog.showModal();
});
byId("print-cancel").addEventListener("click", () => printDialog.close());
byId("print-form").addEventListener("input", () => {
    syncPrintControls();
    scheduleSaveDraft();
});
byId("print-form").addEventListener("submit", event => {
    event.preventDefault();
    printDialog.close();
    window.print();
});
byId("template").addEventListener("click", () => window.print());
document.addEventListener("scriptor-languagechange", syncPrintControls);
window.addEventListener("beforeprint", () => {
    if (printDialog.open) printDialog.close();
    if (byId("sample-panel").hidden) prepareDocumentPrint();
    else prepareTemplatePrint();
});
window.addEventListener("afterprint", () => {
    document.body.classList.remove("document-print", "template");
    byId("print-output").replaceChildren();
    byId("calibration").replaceChildren();
});
