"use strict";

(() => {
    const bridge = window.ScriptorAndroid;
    let pendingSave;

    function encodeSlice(slice) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(",", 2)[1]);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(slice);
        });
    }

    window.addEventListener("scriptor-android-saved", ({detail}) => {
        if (!pendingSave || pendingSave.id !== detail.id) return;
        const {resolve, reject} = pendingSave;
        pendingSave = undefined;
        if (detail.result === "error") reject(new Error("Save failed"));
        else resolve(detail.result === "saved");
    });

    window.scriptorAndroidOpenStream = (filename, mime = "application/octet-stream") => {
        if (pendingSave) throw new Error("Save already in progress");
        const id = bridge.beginExport(filename, mime);
        if (!id) throw new Error("Could not open export file");
        const result = new Promise((resolve, reject) => { pendingSave = {id, resolve, reject}; });
        let settled = false;
        const cancel = () => {
            if (settled) return;
            settled = true;
            bridge.cancelExport(id);
            if (pendingSave?.id === id) pendingSave = undefined;
        };
        return {
            async write(part) {
                const blob = part instanceof Blob ? part : new Blob([part]);
                const sliceSize = 192 * 1024;
                for (let offset = 0; offset < blob.size; offset += sliceSize) {
                    const data = await encodeSlice(blob.slice(offset, offset + sliceSize));
                    if (!bridge.appendExport(id, data)) throw new Error("Could not write export file");
                }
            },
            finish() {
                if (!bridge.finishExport(id)) throw new Error("Could not close export file");
                settled = true;
                return result;
            },
            cancel
        };
    };

    window.scriptorAndroidSave = async (blob, filename) => {
        const stream = window.scriptorAndroidOpenStream(filename, blob.type || "application/octet-stream");
        try {
            await stream.write(blob);
            return await stream.finish();
        } catch (error) {
            stream.cancel();
            throw error;
        }
    };

    window.print = () => {
        const template = !document.getElementById("sample-panel").hidden;
        const format = template ? "A4" : document.getElementById("print-paper").value;
        const settings = template ? {landscape: false, duplex: false} : printSettings();
        window.dispatchEvent(new Event("beforeprint"));
        bridge.printDocument(format, settings.landscape, settings.duplex && settings.faces === "both");
    };

    document.addEventListener("DOMContentLoaded", () => {
        document.getElementById("about-support").removeAttribute("target");
        const editor = document.getElementById("text");
        (document.getElementById("pages-stage") || document.getElementById("pages")).before(editor);
        editor.classList.add("android-text");
        setUiMessage(document.getElementById("editor-help"), "Введите текст или вставьте таблицу в поле.");

        const aside = document.querySelector("#editor-panel > aside");
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        details.className = "android-page-settings";
        setUiMessage(summary, "Настройки листа");
        details.append(summary, ...aside.children);
        aside.append(details);
    });
})();
