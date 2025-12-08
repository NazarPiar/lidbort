const fs = require("fs");

const path = require("path");

const PORT = 9333;

const BASE = "http://127.0.0.1:4180/";

const SHOTS = path.join(__dirname, "..", "screenshots");

const DOWNLOADS = path.join(SHOTS, "downloads");

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
    fs.mkdirSync(DOWNLOADS, {
        recursive: true
    });
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const target = targets.find(t => t.type === "page");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise(r => {
        ws.onopen = r;
    });
    let seq = 0;
    const pending = new Map;
    ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.id && pending.has(m.id)) {
            pending.get(m.id)(m.result);
            pending.delete(m.id);
        }
    };
    const send = (method, params = {}) => new Promise(r => {
        const id = ++seq;
        pending.set(id, r);
        ws.send(JSON.stringify({
            id: id,
            method: method,
            params: params
        }));
    });
    const ev = async expression => (await send("Runtime.evaluate", {
        expression: expression,
        returnByValue: true,
        awaitPromise: true,
        userGesture: true
    })).result.value;
    const shot = async name => {
        const r = await send("Page.captureScreenshot", {
            format: "png"
        });
        fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.data, "base64"));
        console.log("shot", name);
    };
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", {
        width: 1440,
        height: 1e3,
        deviceScaleFactor: 1,
        mobile: false
    });
    await send("Page.navigate", {
        url: BASE
    });
    await sleep(1200);
    await ev("localStorage.clear(); location.reload();");
    await sleep(1200);
    await send("Page.setDownloadBehavior", {
        behavior: "allow",
        downloadPath: DOWNLOADS
    });
    await ev('document.getElementById("exportBtn").click()');
    await sleep(1200);
    const files = fs.readdirSync(DOWNLOADS).filter(f => f.endsWith(".csv"));
    console.log("downloaded:", files);
    if (files.length) {
        const raw = fs.readFileSync(path.join(DOWNLOADS, files[0]), "utf8").replace(/^\uFEFF/, "");
        const rows = raw.split(/\r?\n/);
        console.log("csv rows:", rows.length, "| header:", rows[0].slice(0, 90));
        console.log("csv first:", rows[1].slice(0, 120));
        console.log("csv last:", rows[rows.length - 1].slice(0, 120));
    }
    await send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true
    });
    await send("Page.navigate", {
        url: BASE
    });
    await sleep(1100);
    await ev('document.getElementById("mobileFilters").click()');
    await sleep(400);
    await shot("mobile-filters2.png");
    console.log("apply visible:", await ev('!!document.getElementById("applyFilters").offsetParent'), "| count:", await ev('document.getElementById("applyCount").textContent'));
    await ev('document.getElementById("applyFilters").click()');
    await sleep(350);
    console.log("sidebar closed:", await ev('!document.getElementById("sidebar").classList.contains("is-open")'));
    await ev('document.querySelector(".lead").click()');
    await sleep(450);
    await shot("mobile-drawer2.png");
    console.log("title/badge same row:", await ev(`(()=>{const t=document.querySelector('.drawer__title').getBoundingClientRect(), b=document.querySelector('.drawer__title-row .prio').getBoundingClientRect(); return Math.abs(t.top-b.top) < 12;})()`));
    ws.close();
})().catch(e => {
    console.error("FAIL", e);
    process.exit(1);
});
