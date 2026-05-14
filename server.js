const http = require("http");
const https = require("https");
const { URL } = require("url");

const PORT = process.env.PORT || 8080;
const UPSTREAM = process.env.UPSTREAM || "https://gatishil.com";

const upstream = new URL(UPSTREAM);
const HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
]);

http
  .createServer((req, res) => {
    if (req.url === "/_health") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      return res.end("ok");
    }

    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) {
      const lk = k.toLowerCase();
      if (HOP.has(lk)) continue;
      if (
        lk.startsWith("x-forwarded-") ||
        lk.startsWith("x-render-") ||
        lk.startsWith("cf-")
      )
        continue;
      headers[k] = v;
    }
    headers["host"] = upstream.host;

    const started = Date.now();
    const proxyReq = https.request(
      {
        hostname: upstream.hostname,
        port: upstream.port || 443,
        path: req.url,
        method: req.method,
        headers,
      },
      (upstreamRes) => {
        const respHeaders = {};
        for (const [k, v] of Object.entries(upstreamRes.headers)) {
          if (HOP.has(k.toLowerCase())) continue;
          respHeaders[k] = v;
        }
        console.log(
          `${req.method} ${req.url} -> ${upstreamRes.statusCode} (${
            Date.now() - started
          }ms)`,
        );
        res.writeHead(upstreamRes.statusCode || 502, respHeaders);
        upstreamRes.pipe(res);
      },
    );

    proxyReq.on("error", (e) => {
      console.error("proxy error:", e.message);
      if (!res.headersSent) res.writeHead(502);
      res.end("proxy error: " + e.message);
    });

    if (req.method === "GET" || req.method === "HEAD") {
      proxyReq.end();
    } else {
      req.pipe(proxyReq);
    }
  })
  .listen(PORT, () => {
    console.log(`gatishil-proxy listening on :${PORT} -> ${UPSTREAM}`);
  });
