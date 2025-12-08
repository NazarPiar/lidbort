const fs = require("fs");

const path = require("path");

const PORT = 9333;

const BASE = "http://127.0.0.1:4180/";

const SHOTS = path.join(__dirname, "..", "screenshots");

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

async function main() {
    let targets = [];
    for (let i = 0; i < 40; i++) {
        try {
            const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
            targets = await res.json();
            if (targets.some(t => t.type === "page")) break;
        } catch (e) {}
        await sleep(250);
    }
    const target = targets.find(t => t.type === "page");
    if (!target) throw new Error("No page target");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
        ws.onopen = res;
        ws.onerror = rej;
    });
    let seq = 0;
    const pending = new Map;
    ws.onmessage = event => {
        const msg = JSON.parse(event.data);
        if (msg.id && pending.has(msg.id)) {
            const {resolve: resolve, reject: reject} = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) reject(new Error(JSON.stringify(msg.error))); else resolve(msg.result);
        }
    };
    function send(method, params) {
        const id = ++seq;
        return new Promise((resolve, reject) => {
            pending.set(id, {
                resolve: resolve,
                reject: reject
            });
            ws.send(JSON.stringify({
                id: id,
                method: method,
                params: params || {}
            }));
        });
    }
    async function evaluate(expression) {
        const r = await send("Runtime.evaluate", {
            expression: expression,
            returnByValue: true,
            awaitPromise: true,
            userGesture: true
        });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + " " + JSON.stringify(r.result));
        return r.result.value;
    }
    async function shot(name, full) {
        const r = await send("Page.captureScreenshot", {
            format: "png",
            captureBeyondViewport: !!full
        });
        fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.data, "base64"));
        console.log("shot", name);
    }
    async function key(key, code, vk) {
        await send("Input.dispatchKeyEvent", {
            type: "keyDown",
            key: key,
            code: code,
            windowsVirtualKeyCode: vk,
            nativeVirtualKeyCode: vk,
            text: key
        });
        await send("Input.dispatchKeyEvent", {
            type: "keyUp",
            key: key,
            code: code,
            windowsVirtualKeyCode: vk,
            nativeVirtualKeyCode: vk
        });
    }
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
    await evaluate("localStorage.clear(); location.reload();");
    await sleep(1400);
    console.log("title:", await evaluate("document.title"));
    console.log("rows:", await evaluate('document.querySelectorAll(".lead").length'));
    console.log("callCount:", await evaluate('document.getElementById("callCount").textContent'));
    console.log("rings:", await evaluate('document.getElementById("ringValue").textContent'));
    await evaluate('document.querySelector(".lead").click()');
    await sleep(500);
    console.log("drawer open:", await evaluate('!!document.querySelector("#drawer.is-open")'));
    console.log("drawer title:", await evaluate('document.getElementById("drawerTitle").textContent'));
    console.log("drawer phone:", await evaluate('document.querySelector(".phone-big").textContent.trim()'));
    await shot("drawer.png");
    await evaluate("document.querySelector('[data-set-status=\"talk\"]').click()");
    await sleep(400);
    console.log("status in storage:", await evaluate('JSON.parse(localStorage.getItem("brest-leads-v1"))["1"].status'));
    console.log("sidebar talk count:", await evaluate("document.querySelector('[data-status-filter=\"talk\"] .filter-row__count').textContent"));
    console.log("row chip:", await evaluate("document.querySelector('[data-id=\"1\"] .status-chip').textContent.trim()"));
    await evaluate('const t=document.querySelector("[data-note]"); t.value="Перезвонить директору, интерес к RAG"; t.dispatchEvent(new Event("input",{bubbles:true}));');
    await sleep(800);
    console.log("note in storage:", await evaluate('JSON.parse(localStorage.getItem("brest-leads-v1"))["1"].note'));
    console.log("note flag in row:", await evaluate("!!document.querySelector('[data-id=\"1\"] .lead__flag')"));
    await shot("drawer-status-note.png");
    await evaluate('document.querySelector("[data-close-drawer]").click()');
    await sleep(500);
    await evaluate('document.getElementById("callBtn").click()');
    await sleep(500);
    console.log("call overlay:", await evaluate('!!document.querySelector("#callOverlay.is-open")'));
    console.log("call name:", await evaluate('document.querySelector(".call-name").textContent'));
    console.log("call progress:", await evaluate('document.querySelector(".call-progress__meta b").textContent'));
    await shot("call.png");
    await key("1", "Digit1", 49);
    await sleep(450);
    console.log("after key1 call name:", await evaluate('document.querySelector(".call-name") ? document.querySelector(".call-name").textContent : "done"'));
    console.log("status 1:", await evaluate('JSON.parse(localStorage.getItem("brest-leads-v1"))["1"].status'));
    await evaluate('document.querySelector("[data-call-skip]").click()');
    await sleep(300);
    await evaluate('document.querySelector("[data-call-close]").click()');
    await sleep(400);
    await evaluate("document.querySelector('[data-prio=\"A\"]').click(); document.querySelector('[data-prio=\"C\"]').click();");
    await sleep(300);
    console.log("B-only rows:", await evaluate('document.querySelectorAll(".lead").length'), "result:", await evaluate('document.getElementById("resultCount").textContent'));
    console.log("callCount B-only:", await evaluate('document.getElementById("callCount").textContent'));
    await shot("filter-b.png");
    await evaluate('document.getElementById("resetFilters").click()');
    await sleep(300);
    await evaluate('const s=document.getElementById("search"); s.value="логист"; s.dispatchEvent(new Event("input",{bubbles:true}));');
    await sleep(300);
    console.log("search rows:", await evaluate('document.querySelectorAll(".lead").length'));
    await evaluate('document.getElementById("resetFilters").click()');
    await sleep(300);
    await evaluate("localStorage.clear(); location.reload();");
    await sleep(1200);
    await shot("desktop-clean.png");
    await send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true
    });
    await send("Page.navigate", {
        url: BASE
    });
    await sleep(1200);
    await shot("mobile.png");
    await evaluate('document.getElementById("mobileFilters").click()');
    await sleep(450);
    console.log("mobile sidebar open:", await evaluate('document.getElementById("sidebar").classList.contains("is-open")'));
    await shot("mobile-filters.png");
    await evaluate('document.getElementById("scrim").click()');
    await sleep(300);
    await evaluate('document.querySelector(".lead").click()');
    await sleep(500);
    console.log("mobile drawer:", await evaluate('!!document.querySelector("#drawer.is-open")'));
    await shot("mobile-drawer.png");
    console.log("console errors check done");
    ws.close();
}

main().catch(e => {
    console.error("FAIL", e);
    process.exit(1);
});
