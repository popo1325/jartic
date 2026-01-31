(() => {
    const ACCIDENT_ICON_URL = chrome.runtime.getURL("img/map_info08.svg");

    const DEFAULT_API_BASE = "http://tsf.popo1325.dev/api/jartic";
    const DEFAULT_MAP_TYPE = "d";
    const CONCURRENCY = 20;
    const AUTO_REFRESH_MS = 5 * 60 * 1000;
    const ACCIDENT_ICON_SIZE = 10; // px（JARTICの青丸相当サイズ）
    const ICON_CONSTRUCTION = chrome.runtime.getURL("img/map_info17.svg");


    // ===== SVG Overlay globals =====
    const SVG_ROOT_ID = "jartic-svg-root";
    const SVG_LAYER_ID = "jartic-svg-layer";

    let svgRoot = null;
    let svgLayer = null;

    // ===== 設定ここから =====

    // ヘルパー
    const rangeArea = (prefix, start, end) =>
        Array.from({ length: end - start + 1 }, (_, i) =>
            `${prefix}${String(start + i).padStart(2, "0")}`
        );

    // ---- エリアコード定義 ----

    // A系
    const AREAS_A_1_11 = rangeArea("A", 1, 11);   // A01 〜 A11
    const AREAS_A_1_22 = rangeArea("A", 1, 22);   // A01 〜 A22（広域）※r2で使用

    // C系
    const AREAS_C_1_5 = rangeArea("C", 1, 5);    // C01 〜 C05
    const AREAS_C_SINGLE = ["C01"];                // 単独指定用

    // R系
    const AREAS_R_MAIN = rangeArea("R", 1, 47);    // R01 〜 R47
    const AREAS_R_SUB = ["R01_1", "R01_2", "R01_3", "R01_4", "R01_5"];

    // ---- レイヤ定義（完全版） ----

    const LAYERS = [
        // ========================
        // r2（広域・高速系）
        // ========================

        // r2 900: A01 ~ A22
        { key: "r2-900-a", r: "r2", category: "900", areas: AREAS_A_1_22 },

        // r2 900: C01 ~ C05
        { key: "r2-900-c", r: "r2", category: "900", areas: AREAS_C_1_5 },

        // ========================
        // r1（詳細・一般道）
        // ========================

        // r1 301: A01 ~ A11
        { key: "r1-301-a", r: "r1", category: "301", areas: AREAS_A_1_11 },

        // r1 301: C01 ~ C05
        { key: "r1-301-c", r: "r1", category: "301", areas: AREAS_C_1_5 },

        // r1 301: R01 ~ R47
        { key: "r1-301-r", r: "r1", category: "301", areas: AREAS_R_MAIN },

        // r1 301: R01_1 ~ R01_5
        { key: "r1-301-r-sub", r: "r1", category: "301", areas: AREAS_R_SUB },

        // ------------------------

        // r1 401
        { key: "r1-401-a", r: "r1", category: "401", areas: AREAS_A_1_11 },
        { key: "r1-401-c", r: "r1", category: "401", areas: AREAS_C_1_5 },
        { key: "r1-401-r", r: "r1", category: "401", areas: AREAS_R_MAIN },

        // r1 501
        { key: "r1-501-a", r: "r1", category: "501", areas: AREAS_A_1_11 },

        // r1 601
        { key: "r1-601-a", r: "r1", category: "601", areas: AREAS_A_1_11 },

        // r1 801: C01 のみ
        { key: "r1-801-c", r: "r1", category: "801", areas: AREAS_C_SINGLE },

        // ------------------------
        // 特殊・補助カテゴリ
        // ------------------------

        { key: "r1-900-a", r: "r1", category: "900", areas: AREAS_A_1_11 },
        { key: "r1-901-a", r: "r1", category: "901", areas: AREAS_A_1_11 },
        { key: "r1-902-a", r: "r1", category: "902", areas: AREAS_A_1_11 },
        { key: "r1-903-a", r: "r1", category: "903", areas: AREAS_A_1_11 },
        { key: "r1-904-a", r: "r1", category: "904", areas: AREAS_A_1_11 },

        // 大規模イベント系
        { key: "r1-1101-a", r: "r1", category: "1101", areas: AREAS_A_1_11 },
        { key: "r1-1301-a", r: "r1", category: "1301", areas: AREAS_A_1_11 },

        // 工事・長期規制
        { key: "r1-15011-a", r: "r1", category: "15011", areas: AREAS_A_1_11 },
        { key: "r1-15012-a", r: "r1", category: "15012", areas: AREAS_A_1_11 },
    ];

    // ===== 設定ここまで =====

    // ===== 設定ここまで =====

    function injectMarkerCssOnce() {
        if (document.getElementById("jartic-overlay-css")) return;

        const css = document.createElement("style");
        css.id = "jartic-overlay-css";
        css.textContent = `
    .jartic-overlay-root{
      position:fixed;
      inset:0;
      z-index: 999999; /* できるだけ前面 */
      pointer-events:none; /* 地図操作を邪魔しない */
    }
    .jartic-marker{
      position:absolute;
      width:24px;
      height:24px;
      transform: translate(-50%, -50%);
      background-repeat:no-repeat;
      background-position:center;
      background-size:contain;
      pointer-events:auto;
      cursor:pointer;
    }
    .jartic-marker.jartic-accident{
      background-image: url("${chrome.runtime.getURL("img/map_info08.svg")}");
    }
    /* 例：今後増やすならこう */
    .jartic-marker.jartic-regulation{
      background-image: url("${chrome.runtime.getURL("img/map_regulation.svg")}");
    }
    .jartic-marker.jartic-construction{
      background-image: url("${chrome.runtime.getURL("img/map_construction.svg")}");
    }
  `;
        document.documentElement.appendChild(css);
    }
    function ensureOverlayRoot() {
        let root = document.getElementById("jartic-overlay-root");
        if (!root) {
            root = document.createElement("div");
            root.id = "jartic-overlay-root";
            root.className = "jartic-overlay-root";
            document.documentElement.appendChild(root);
        }
        return root;
    }


    function classifyKind(feature) {
        const layerKey = feature?.__layerKey || "";
        const p = feature?.properties || {};

        // 1) まず layer で大分類（確実）
        if (layerKey === "r1-801") return "ic_io"; // 入口/出口ポイント

        // 2) properties による補助（あるデータだけ効く）
        // よくありがちなキー候補を “文字列化して総なめ”
        const texts = [];
        for (const k of Object.keys(p)) {
            const v = p[k];
            if (v == null) continue;
            if (typeof v === "string") texts.push(v);
        }
        const s = texts.join(" ");

        // 事故/規制/工事/天候っぽい単語で分類（暫定）
        if (/(事故|衝突|故障車|横転)/.test(s)) return "accident";
        if (/(工事|作業|点検|規制工事)/.test(s)) return "construction";
        if (/(雪|凍結|強風|大雨|霧)/.test(s)) return "weather";
        if (/(通行止|車線規制|速度規制|片側交互|入口閉鎖|出口閉鎖)/.test(s)) return "restriction";

        // 3) layer が r1 系なら基本は規制寄り扱い（暫定）
        if (/^r1-/.test(layerKey)) return "restriction";

        return "other";
    }

    function svgAccidentIcon(coords, feature, view, centerWorld, screenW, screenH) {
        ensureSvgLayer();

        const [lng, lat] = coords;
        const w = lngLatToWorldPx(lng, lat, view.zoom);
        const p = worldToScreenPx(w, centerWorld, screenW, screenH);
        const x = Math.round(p.x - ACCIDENT_ICON_SIZE / 2);
        const y = Math.round(p.y - ACCIDENT_ICON_SIZE / 2);

        const img = document.createElementNS("http://www.w3.org/2000/svg", "image");
        img.setAttributeNS(null, "href", ACCIDENT_ICON_URL);
        img.setAttribute("x", x);
        img.setAttribute("y", y);
        img.setAttribute("width", ACCIDENT_ICON_SIZE);
        img.setAttribute("height", ACCIDENT_ICON_SIZE);

        // ★クリック対象にする
        img.style.pointerEvents = "auto";
        img.style.cursor = "pointer";

        // ★詳細データを埋め込む（properties中心）
        const payload = {
            kind: feature.__layerKey,
            properties: feature.properties || {},
            geometry: feature.geometry?.type,
            coords, // [lng,lat]
        };
        img.dataset.jartic = JSON.stringify(payload);

        svgLayer.appendChild(img);
    }

    function svgLineHitArea(coords, feature, view, centerWorld, screenW, screenH) {
        ensureSvgLayer();

        if (!Array.isArray(coords) || coords.length < 2) return;

        // coords -> SVG path "d"
        let d = "";
        let started = false;
        for (const c of coords) {
            const lng = c[0], lat = c[1];
            if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

            const w = lngLatToWorldPx(lng, lat, view.zoom);
            const p = worldToScreenPx(w, centerWorld, screenW, screenH);

            d += (started ? "L" : "M") + `${Math.round(p.x)} ${Math.round(p.y)} `;
            started = true;
        }
        if (!started) return;

        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", d.trim());
        path.setAttribute("fill", "none");

        // ★見た目は Canvas に任せるので透明
        path.setAttribute("stroke", "transparent");
        path.setAttribute("stroke-width", "14"); // ←当たり判定の太さ（好みで）
        path.style.pointerEvents = "stroke";     // ★線の上だけ当たる
        path.style.cursor = "pointer";

        // ★クリック時に出すデータ
        const payload = {
            kind: feature.__kind || feature.__layerKey || "line",
            layerKey: feature.__layerKey,
            properties: feature.properties || {},
            geometry: feature.geometry?.type,
        };
        path.dataset.jartic = JSON.stringify(payload);

        svgLayer.appendChild(path);
    }

    let infoPopupEl = null;
    function ensureSvgLayer() {
        if (svgRoot && svgLayer) return;

        const root = document.createElement("div");
        root.id = SVG_ROOT_ID;
        Object.assign(root.style, {
            position: "fixed",
            inset: "0",
            zIndex: "999999",
            pointerEvents: "none", // 基本は貫通
        });

        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("width", "100%");
        svg.setAttribute("height", "100%");
        svg.style.pointerEvents = "none"; // ★ここ重要（noneにしない）

        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.id = SVG_LAYER_ID;
        svg.appendChild(g);
        root.appendChild(svg);
        document.documentElement.appendChild(root);

        svgRoot = root;
        svgLayer = g;

        // ★イベント委譲：data-jartic をクリックしたら開く
        svg.addEventListener("click", (ev) => {
            const target = ev.target?.closest?.("[data-jartic]");
            if (!target) return;

            ev.preventDefault();
            ev.stopPropagation();

            let data;
            try { data = JSON.parse(target.dataset.jartic || "{}"); }
            catch { data = {}; }

            showInfoPopup(data, ev.clientX, ev.clientY);
        });

        // ★外側クリックで閉じる（popup自身 or data-jarticクリックは除外）
        window.addEventListener("click", (ev) => {
            // popupをクリックしたなら閉じない
            if (infoPopupEl && ev.target?.closest?.("#jartic-info-popup")) return;

            // 次のクリックが data-jartic なら svg 側で処理するので閉じない
            if (ev.target?.closest?.("[data-jartic]")) return;

            hideInfoPopup();
        }, true);
    }


    function buildPopupRows(props) {
        return [
            ["路線名称", Array.isArray(props.pd) ? props.pd.join("、") : (props.pd ?? "")],
            ["方向", props.d ?? ""],
            ["規制区間", props.i ?? ""],
            ["規制原因", props.c ?? ""],
            ["規制内容", props.rd ?? ""],
            ["障害処理状況", props.a ?? ""],
        ].filter(row => row[1]);
    }
    function renderTable(rows) {
        const table = document.createElement("table");
        table.className = "jartic-popup-table";

        for (const [label, value] of rows) {
            const tr = document.createElement("tr");

            const th = document.createElement("th");
            th.textContent = label;

            const td = document.createElement("td");
            td.textContent = value;

            tr.appendChild(th);
            tr.appendChild(td);
            table.appendChild(tr);
        }
        return table;
    }
    function showInfoPopup(data, x, y) {
        hideInfoPopup();

        const el = document.createElement("div");
        el.id = "jartic-info-popup";
        Object.assign(el.style, {
            position: "fixed",
            width: "320px",
            maxHeight: "260px",
            overflow: "auto",
            zIndex: "2147483647",
            background: "#fff",
            border: "1px solid rgba(0,0,0,.2)",
            borderRadius: "12px",
            boxShadow: "0 8px 24px rgba(0,0,0,.18)",
            padding: "10px 12px",
            font: "12px/1.4 sans-serif",
            pointerEvents: "auto",
        });

        const p = data.properties || {};

        // ===== ヘッダ（任意）=====
        const header = document.createElement("div");
        header.style.fontWeight = "700";
        header.style.marginBottom = "8px";
        header.textContent = "交通情報";
        el.appendChild(header);

        // ===== テーブル =====
        const rows = buildPopupRows(p);
        const table = renderTable(rows);

        // テーブルの見た目（CSSが無い場合の最低限）
        table.style.width = "100%";
        table.style.borderCollapse = "collapse";
        table.querySelectorAll("th").forEach(th => {
            th.style.textAlign = "left";
            th.style.verticalAlign = "top";
            th.style.whiteSpace = "nowrap";
            th.style.padding = "6px 8px 6px 0";
            th.style.color = "#333";
            th.style.fontWeight = "700";
            th.style.width = "7.5em";
        });
        table.querySelectorAll("td").forEach(td => {
            td.style.padding = "6px 0";
            td.style.color = "#111";
            td.style.wordBreak = "break-word";
        });

        el.appendChild(table);

        document.documentElement.appendChild(el);
        infoPopupEl = el;

        // ===== 位置決め（線の上に被らない + 画面内に収める）=====
        positionPopup(el, x, y, data); // 下の関数を追加
    }
    function positionPopup(el, x, y, data) {
        const pad = 12;

        // いったん描画してサイズ確定（display:none じゃない前提）
        // el は既に DOM に append 済みなので getBoundingClientRect が取れる
        const rect = el.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;

        // クリック位置の「右下」に出したい
        let left = x + 12;
        let top = y + 12;

        // 右にはみ出すなら左側へ
        if (left + rect.width + pad > vw) {
            left = x - 12 - rect.width;
        }
        // それでもはみ出すなら画面内に押し込む
        left = Math.max(pad, Math.min(left, vw - pad - rect.width));

        // 下にはみ出すなら上側へ
        if (top + rect.height + pad > vh) {
            top = y - 12 - rect.height;
        }
        top = Math.max(pad, Math.min(top, vh - pad - rect.height));

        el.style.left = `${Math.round(left)}px`;
        el.style.top = `${Math.round(top)}px`;
    }


    function hideInfoPopup() {
        if (infoPopupEl) {
            infoPopupEl.remove();
            infoPopupEl = null;
        }
    }

    function escapeHtml(s) {
        return String(s ?? "").replace(/[&<>"']/g, (c) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        }[c]));
    }



    // ===== UI（ステータスだけ） =====
    const badge = document.createElement("div");
    badge.style.cssText = `
    position: fixed; z-index: 2147483647; left: 12px; bottom: 12px;
    background: rgba(0,0,0,0.75); color: #fff;
    border-radius: 10px; padding: 8px 10px;
    font: 12px/1.4 sans-serif;
    max-width: min(520px, calc(100% - 24px));
    white-space: pre-wrap;
  `;
    document.documentElement.appendChild(badge);
    const setBadge = (s) => (badge.textContent = s);


    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    canvas.style.cssText = `
    position: fixed; left: 0; top: 0; width: 100vw; height: 100vh;
    z-index: 2147483646;
    pointer-events: none;
  `;
    document.documentElement.appendChild(canvas);

    let enabled = true;
    let lastAllFeatures = []; // ここに「全部取得したfeatures」を保持
    let settings = {
        apiBase: DEFAULT_API_BASE,
        mapType: DEFAULT_MAP_TYPE,
        kindEnabled: {}
    };

    function ensureOverlayRoot() {
        let root = document.getElementById("jartic-overlay-root");
        if (!root) {
            root = document.createElement("div");
            root.id = "jartic-overlay-root";
            root.className = "jartic-overlay-root";
            document.documentElement.appendChild(root);
        }
        return root;
    }
    function ensurePopup() {
        let pop = document.getElementById("jartic-popup");
        if (!pop) {
            pop = document.createElement("div");
            pop.id = "jartic-popup";
            pop.style.cssText = `
      position: fixed;
      z-index: 1000000;
      max-width: min(360px, calc(100% - 24px));
      background: rgba(0,0,0,0.85);
      color: #fff;
      padding: 10px 12px;
      border-radius: 10px;
      font: 12px/1.4 sans-serif;
      box-shadow: 0 6px 18px rgba(0,0,0,0.25);
      display: none;
      pointer-events: auto;
    `;
            document.documentElement.appendChild(pop);

            // どこかクリックしたら閉じる（アイコン以外）
            window.addEventListener("click", (e) => {
                const t = e.target;
                if (t && t.closest && t.closest(".jartic-marker")) return;
                pop.style.display = "none";
            }, true);
        }
        return pop;
    }

    function kindToClass(kind) {
        if (kind === "accident") return "jartic-accident";
        if (kind === "regulation") return "jartic-regulation";
        if (kind === "construction") return "jartic-construction";
        return null;
    }
    function latLngToScreen(lat, lng, view) {
        const screenW = window.innerWidth;
        const screenH = window.innerHeight;

        const centerWorld = lngLatToWorldPx(view.lng, view.lat, view.zoom);
        const world = lngLatToWorldPx(lng, lat, view.zoom);

        return worldToScreenPx(world, centerWorld, screenW, screenH);
    }


    function redrawDomMarkers(allFeatures, view) {
        injectMarkerCssOnce();
        const root = ensureOverlayRoot();

        // いったん全消し（軽量運用ならこれでOK）
        root.textContent = "";
        const popup = ensurePopup();
        for (let i = 0; i < allFeatures.length; i++) {
            const f = allFeatures[i];
            const kind = f.__kind; // あなたの付与ロジックに合わせる
            const cls = kindToClass(kind);
            if (!cls) continue;

            const g = f.geometry;
            if (!g || g.type !== "Point") continue;

            const [lng, lat] = g.coordinates;

            // ★ここはあなたの既存の変換関数を使う（lat/lng -> screenX/screenY）
            const { x, y } = latLngToScreen(lat, lng, view); // ←既存に合わせて差し替え

            const el = document.createElement("div");
            el.className = `jartic-marker ${cls}`;
            el.style.left = `${x}px`;
            el.style.top = `${y}px`;
            el.dataset.idx = String(i);

            el.addEventListener("click", (ev) => {
                ev.stopPropagation(); // 地図クリック扱いにしない

                // なるべく見やすい内容にする（propertiesが巨大でも落ちにくく）
                const p = f.properties || {};
                const title = p.title || p.name || p.road_name || p.roadName || "(no title)";
                const desc = p.description || p.desc || p.detail || "";

                popup.innerHTML = `
        <div style="font-weight:700; margin-bottom:6px;">${escapeHtml(String(title))}</div>
        <div style="opacity:.9; white-space:pre-wrap;">${escapeHtml(String(desc))}</div>
        <div style="margin-top:8px; opacity:.7;">kind: ${escapeHtml(String(kind))}</div>
      `;

                // 画面外に出ない位置に出す（マーカー付近）
                const pad = 12;
                const w = 360;
                const left = Math.max(pad, Math.min(x + 12, window.innerWidth - pad - w));
                const top = Math.max(pad, Math.min(y + 12, window.innerHeight - pad - 140));
                popup.style.left = `${left}px`;
                popup.style.top = `${top}px`;
                popup.style.display = "block";
            });
            root.appendChild(el);
        }
    }


    // 見た目（最低限）
    const STROKE_COLOR = "rgba(229,57,53,0.9)";
    const STROKE_WIDTH = 4;
    const POINT_COLOR = "rgba(30,136,229,0.9)";
    const POINT_RADIUS = 5;

    function resizeCanvas() {
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(window.innerWidth * dpr);
        canvas.height = Math.floor(window.innerHeight * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // URLから中心&ズーム
    function parseViewFromUrl() {
        const m = location.href.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+(?:\.\d+)?)z/);
        if (!m) return null;
        const lat = Number(m[1]);
        const lng = Number(m[2]);
        const zoom = Number(m[3]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(zoom)) return null;
        return { lat, lng, zoom };
    }

    // Web Mercator
    function clampLat(lat) {
        return Math.max(Math.min(lat, 85.05112878), -85.05112878);
    }
    function lngLatToWorldPx(lng, lat, zoom) {
        const scale = 256 * Math.pow(2, zoom);
        const x = (lng + 180) / 360 * scale;
        const φ = (clampLat(lat) * Math.PI) / 180;
        const y = (1 - Math.log(Math.tan(φ) + 1 / Math.cos(φ)) / Math.PI) / 2 * scale;
        return { x, y };
    }
    function worldToScreenPx(world, centerWorld, screenW, screenH) {
        return { x: world.x - centerWorld.x + screenW / 2, y: world.y - centerWorld.y + screenH / 2 };
    }

    // background経由fetch
    async function fetchJson(url) {
        const res = await chrome.runtime.sendMessage({ type: "FETCH_JSON", url });
        if (!res?.ok) throw new Error(`fetch failed status=${res?.status} url=${url} ${res?.error || ""}`);
        return JSON.parse(res.text);
    }

    async function poolMap(items, worker, concurrency) {
        const results = new Array(items.length);
        let idx = 0;
        async function run() {
            while (idx < items.length) {
                const cur = idx++;
                try { results[cur] = { ok: true, value: await worker(items[cur], cur) }; }
                catch (e) { results[cur] = { ok: false, error: e }; }
            }
        }
        const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => run());
        await Promise.all(runners);
        return results;
    }

    function buildAllUrls(apiBase, mapType) {
        const base = apiBase.replace(/\/+$/, "");
        const urls = [];
        const meta = []; // urls[i] がどの layer 由来か保持

        for (const layer of LAYERS) {
            for (const area of layer.areas) {
                urls.push(`${base}/${layer.r}/${layer.category}/${area}?map_type=${encodeURIComponent(mapType)}`);
                meta.push({ layerKey: layer.key, r: layer.r, category: layer.category, area });
            }
        }
        return { urls, meta };
    }

    // ===== “全部取得”して feature に layerKey を付与して保持 =====
    async function fetchAll() {
        const { urls, meta } = buildAllUrls(settings.apiBase, settings.mapType);




        const results = await poolMap(urls, (u) => fetchJson(u), CONCURRENCY);

        const all = [];
        let okCount = 0;
        let errCount = 0;

        for (let i = 0; i < results.length; i++) {
            const r = results[i];
            if (r?.ok && r.value?.type === "FeatureCollection" && Array.isArray(r.value.features)) {
                okCount++;
                const layerKey = meta[i].layerKey;
                // feature にタグ付け
                for (const f of r.value.features) {
                    if (f && typeof f === "object") {
                        f.__layerKey = layerKey;
                        f.__src = meta[i]; // デバッグ用
                        f.__kind = classifyKind(f); // ★追加
                        all.push(f);
                    }
                }
            } else {
                errCount++;
            }
        }

        lastAllFeatures = all;



        redraw();
    }

    function clear() {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }

    function strokeLine(coords, view, centerWorld, screenW, screenH, layers) {
        if (!Array.isArray(coords) || coords.length < 2) return;

        ctx.beginPath();
        let started = false;

        for (const c of coords) {
            const lng = c[0], lat = c[1];
            if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

            const w = lngLatToWorldPx(lng, lat, view.zoom);
            const p = worldToScreenPx(w, centerWorld, screenW, screenH);

            if (!started) { ctx.moveTo(p.x, p.y); started = true; }
            else ctx.lineTo(p.x, p.y);
        }
        if (!started) return;

        const drawLayers = Array.isArray(layers) && layers.length
            ? layers
            : [{ color: "#000000", width: 3, dash: [] }];

        for (const L of drawLayers) {
            ctx.save();
            ctx.lineWidth = L.width ?? 3;
            ctx.lineJoin = "round";
            ctx.strokeStyle = L.color ?? "#000000";
            ctx.setLineDash(L.dash ?? []);
            ctx.lineDashOffset = L.offset ?? 0;
            ctx.stroke();
            ctx.restore();
        }
    }

    function getLineLayersByCs(csRaw) {
        const cs = csRaw == null ? "" : String(csRaw);

        // map.js: 401 / 402
        if (cs === "401") return [{ color: "#ff0000", width: 3, dash: [] }];
        if (cs === "402") return [{ color: "#ff8000", width: 3, dash: [] }];

        // map.js: chain tire 61 = solid #3300ff + dashed #3399ff
        if (cs === "61") {
            return [
                { color: "#3300ff", width: 3, dash: [] },
                { color: "#3399ff", width: 3, dash: [15, 15] },
            ];
        }

        // map.js: winter tire 62
        if (cs === "62") return [{ color: "#3399ff", width: 3, dash: [] }];

        // map.js: emergency routes
        if (cs === "84A") {
            return [
                { color: "#ff00cc", width: 3, dash: [] },
                { color: "#000000", width: 3, dash: [15, 15] },
            ];
        }
        if (cs === "21") return [{ color: "#99cc00" }];

        if (cs === "86A") {
            return [
                { color: "#00a800", width: 3, dash: [] },
                { color: "#000000", width: 3, dash: [15, 15] },
            ];
        }

        // map.js: detour
        if (cs === "85M") return [{ color: "#385723", width: 3, dash: [] }];

        if (cs === "01") return [{ color: "#000000", width: 3, dash: [] }];

        // ★あなたの例: cs="31" はここに入る（規制線 = 緑）
        // map.js は多くの “数値cs” を規制線(It=#99cc00)で描くので、
        // それっぽいものはまとめて緑に寄せる
        if (/^\d+$/.test(cs)) {
            return [{ color: "#99cc00", width: 3, dash: [] }];
        }

        // default
        return [{ color: "#000000", width: 3, dash: [] }];
    }
    // map.js Bt[cs] 準拠：cs -> icon file
    function getIconPathByCs(csRaw) {
        // "01" みたいなのも来るので文字列化 + 先頭ゼロ保持
        const cs = String(csRaw ?? "").trim();

        // 01 / 10 / 12 -> map_info09
        if (cs === "01" || cs === "10" || cs === "12") return "img/map_info09.svg";

        // 04 -> map_info10
        if (cs === "04") return "img/map_info10.svg";

        // 05 -> map_info11
        if (cs === "05") return "img/map_info11.svg";

        // 13 -> map_info13
        if (cs === "13") return "img/map_info13.svg";

        // 14 -> map_info14
        if (cs === "14") return "img/map_info14.svg";

        // 25 -> map_info15
        if (cs === "25") return "img/map_info15.svg";

        // 26 -> map_info16
        if (cs === "26") return "img/map_info16.svg";

        // 21/22/23/24/31/32/34/35/37/38/40/57/58/59/97/98 -> map_info17
        if (
            cs === "21" || cs === "22" || cs === "23" || cs === "24" ||
            cs === "31" || cs === "32" || cs === "34" || cs === "35" ||
            cs === "37" || cs === "38" || cs === "40" ||
            cs === "57" || cs === "58" || cs === "59" ||
            cs === "97" || cs === "98"
        ) return "img/map_info17.svg";

        // 61 -> map_info18
        if (cs === "61") return "img/map_info18.svg";

        // 70 -> map.js側が src を直接持っていないので保留
        if (cs === "70") return null;

        return null;
    }

    function getIconHrefByCs(csRaw) {
        const path = getIconPathByCs(csRaw);
        return path ? chrome.runtime.getURL(path) : null;
    }

    function fillPoint(coord, view, centerWorld, screenW, screenH) {
        const lng = coord[0], lat = coord[1];
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
        const w = lngLatToWorldPx(lng, lat, view.zoom);
        const p = worldToScreenPx(w, centerWorld, screenW, screenH);
        ctx.beginPath();
        ctx.arc(p.x, p.y, POINT_RADIUS, 0, Math.PI * 2);
        ctx.fill();
    } function svgIconAtP(feature, view, centerWorld, screenW, screenH, iconHref, size = 22) {
        ensureSvgLayer(); // svgRoot/svgHitLayer などを作るやつ

        const p = feature?.properties?.p;
        if (!Array.isArray(p) || !Array.isArray(p[0]) || p[0].length < 2) return;

        const lng = Number(p[0][0]);
        const lat = Number(p[0][1]);
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;

        const w = lngLatToWorldPx(lng, lat, view.zoom);
        const s = worldToScreenPx(w, centerWorld, screenW, screenH);

        // グループ（クリックも拾えるように）
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.setAttribute("transform", `translate(${Math.round(s.x)}, ${Math.round(s.y)})`);
        g.style.pointerEvents = "auto";
        g.style.cursor = "pointer";

        // ポップアップ用データ（今の仕組みに合わせて）
        g.dataset.jartic = JSON.stringify({
            kind: feature.__kind || feature.__layerKey || "point",
            layerKey: feature.__layerKey,
            properties: feature.properties || {},
            geometry: feature.geometry?.type,
        });

        // SVG画像アイコン
        const img = document.createElementNS("http://www.w3.org/2000/svg", "image");
        img.setAttribute("href", iconHref);
        img.setAttribute("width", String(size));
        img.setAttribute("height", String(size));
        img.setAttribute("x", String(-size / 2));
        img.setAttribute("y", String(-size / 2));
        img.style.pointerEvents = "none"; // クリックは親gで拾う

        g.appendChild(img);
        svgLayer.appendChild(g); // ※ hit layer に置くとクリックが楽（visualに置くなら pointerEvents調整）
    }



    function redraw() {
        ensureSvgLayer();

        // ★修正ポイント1: accidentLayer と svg の記述を削除し、svgLayer のクリアのみにする
        if (svgLayer) {
            while (svgLayer.firstChild) {
                svgLayer.removeChild(svgLayer.firstChild);
            }
        }

        if (!enabled) return;
        clear(); // Canvasのクリア

        const view = parseViewFromUrl();
        if (!view) {
            // URLに @lat,lng,zoomz が無い状態
            return;
        }

        // ★修正ポイント2: svg変数は存在しないため、svgRootから取得して更新する
        if (svgRoot) {
            const svgEl = svgRoot.querySelector('svg');
            if (svgEl) {
                svgEl.setAttribute("viewBox", `0 0 ${window.innerWidth} ${window.innerHeight}`);
            }
        }

        const screenW = window.innerWidth;
        const screenH = window.innerHeight;
        const centerWorld = lngLatToWorldPx(view.lng, view.lat, view.zoom);

        ctx.lineWidth = STROKE_WIDTH;
        ctx.strokeStyle = STROKE_COLOR;
        ctx.fillStyle = POINT_COLOR;

        for (const f of lastAllFeatures) {
            const kind = f?.__kind || "other";
            if (settings.kindEnabled && settings.kindEnabled[kind] === false) continue;

            const g = f?.geometry;
            if (!g) continue;

            if (kind === "accident") {
                if (g.type === "Point") {
                    svgAccidentIcon(g.coordinates, f, view, centerWorld, screenW, screenH);
                    continue;
                }
                if (g.type === "MultiPoint") {
                    for (const p of g.coordinates) svgAccidentIcon(p, f, view, centerWorld, screenW, screenH);
                    continue;
                }
            }

            const cs = f?.properties?.cs;       // ← 線の properties.cs を使う
            const layers = getLineLayersByCs(cs);
            const props = f?.properties || {};


            // ★ p地点アイコン（map.js Bt[cs] 準拠）
            const iconHref = getIconHrefByCs(cs);
            if (iconHref && Array.isArray(props.p) && props.p[0]) {
                const iconSize = calcIconSizeByZoom(view.zoom, {
                    baseZoom: 16,
                    maxSize: 24,
                    minSize: 10
                });

                svgIconAtP(
                    f,
                    view,
                    centerWorld,
                    screenW,
                    screenH,
                    iconHref,
                    iconSize
                );
            }


            if (g.type === "LineString") {
                strokeLine(g.coordinates, view, centerWorld, screenW, screenH, layers);
                svgLineHitArea(g.coordinates, f, view, centerWorld, screenW, screenH);
            } else if (g.type === "MultiLineString") {
                for (const line of g.coordinates) {
                    strokeLine(line, view, centerWorld, screenW, screenH, layers);
                    svgLineHitArea(line, f, view, centerWorld, screenW, screenH);
                }
            }


        }
    }
    function calcIconSizeByZoom(viewZoom, {
        baseZoom = 16,   // このズームで maxSize
        maxSize = 24,  // 最大サイズ(px)
        minSize = 10   // 小さくなりすぎ防止（任意）
    } = {}) {
        // ズーム差分でスケール
        const scale = Math.pow(2, viewZoom - baseZoom);

        // scale * maxSize だと拡大してしまうので clamp
        const size = maxSize * Math.min(1, scale);

        return Math.max(minSize, size);
    }


    // URL変化で再描画
    let lastHref = location.href;
    function tick() {
        if (!enabled) return;
        if (location.href !== lastHref) {
            lastHref = location.href;
            redraw();
        }
        requestAnimationFrame(tick);
    }

    async function loadSettings() {
        const saved = await chrome.storage.local.get([
            "jarticApiBase",
            "jarticMapType",
            "jarticKindEnabled"
        ]);

        settings.apiBase = saved.jarticApiBase || DEFAULT_API_BASE;
        settings.mapType = saved.jarticMapType || DEFAULT_MAP_TYPE;

        settings.kindEnabled = saved.jarticKindEnabled || {
            restriction: true, accident: true, construction: true, weather: true, ic_io: true, other: false
        };
    }


    // popupからの「設定更新」通知で再描画（再fetchはしない）
    chrome.runtime.onMessage.addListener((msg) => {
        if (msg?.type === "JARTIC_SETTINGS_UPDATED") {
            (async () => {
                await loadSettings();

                redraw();
            })();
        }
    });

    (async () => {
        resizeCanvas();
        window.addEventListener("resize", () => { resizeCanvas(); redraw(); });

        await loadSettings();
        await fetchAll();

        setInterval(() => fetchAll(), AUTO_REFRESH_MS);
        requestAnimationFrame(tick);
    })();
})();
