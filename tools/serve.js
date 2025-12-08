const http = require("http");

const fs = require("fs");

const path = require("path");

const root = path.join(__dirname, "..");

const port = Number(process.env.PORT || 4173);

const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".woff2": "font/woff2",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".csv": "text/csv; charset=utf-8"
};

http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p === "/") p = "/index.html";
    const file = path.join(root, path.normalize(p).replace(/^([/\\])+/, ""));
    if (!file.startsWith(root)) {
        res.writeHead(403);
        return res.end("Forbidden");
    }
    fs.readFile(file, (err, data) => {
        if (err) {
            res.writeHead(404);
            return res.end("Not found");
        }
        res.writeHead(200, {
            "Content-Type": types[path.extname(file)] || "application/octet-stream"
        });
        res.end(data);
    });
}).listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
