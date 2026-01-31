chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    (async () => {
        try {
            if (msg?.type !== "FETCH_JSON") return;
            const url = String(msg.url || "");
            if (!url) throw new Error("url empty");

            const res = await fetch(url, { cache: "no-store" });
            const text = await res.text();

            sendResponse({ ok: res.ok, status: res.status, text });
        } catch (e) {
            sendResponse({ ok: false, status: 0, error: String(e?.message || e) });
        }
    })();
    return true;
});
