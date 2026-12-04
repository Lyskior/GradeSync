
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const data = path.join(root, "data");

const port = Number(process.env.PORT || 3000);
const isHosted = process.env.RENDER === "true";
const host = isHosted ? "0.0.0.0" : "127.0.0.1";

let busy = false;

const read = async (p) =>
  JSON.parse(await fs.readFile(p, "utf8"));

async function grades() {
  // Hosted version uses demo data until secure
  // individual student accounts are implemented.
  if (isHosted) {
    return {
      courses: await read(path.join(data, "demo.json")),
      demo: true,
      updated: null,
    };
  }

  try {
    const file = path.join(data, "grades.json");

    return {
      courses: await read(file),
      demo: false,
      updated: (await fs.stat(file)).mtime.toISOString(),
    };
  } catch (e) {
    if (e.code !== "ENOENT") throw e;

    return {
      courses: await read(path.join(data, "demo.json")),
      demo: true,
      updated: null,
    };
  }
}

const server = http.createServer(async (req, res) => {
  const json = (value, status = 200) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });

    res.end(JSON.stringify(value));
  };

  try {
    // Restrict local installations to localhost.
    // Render handles public HTTPS access.
    if (
      !isHosted &&
      req.headers.host !== `localhost:${port}` &&
      req.headers.host !== `127.0.0.1:${port}`
    ) {
      return json({ error: "Local access only" }, 403);
    }

    const u = new URL(req.url, "http://localhost");

    // Render health check.
    if (u.pathname === "/health") {
      return json({ status: "ok" });
    }

    // Retrieve current grades or demo data.
    if (
      u.pathname === "/api/grades" &&
      req.method === "GET"
    ) {
      return json(await grades());
    }

    // PowerSchool synchronization.
    if (
      u.pathname === "/api/sync" &&
      req.method === "POST"
    ) {
      if (isHosted) {
        return json(
          {
            error:
              "Live synchronization is not enabled on the hosted demo.",
          },
          403
        );
      }

      if (
        req.headers.origin !== `http://${req.headers.host}` ||
        req.headers["content-type"] !== "application/json"
      ) {
        return json({ error: "Invalid origin" }, 403);
      }

      if (busy) {
        return json(
          { error: "Sync already running" },
          409
        );
      }

      busy = true;

      try {
        const { sync } = await import("./sync.mjs");

        await sync();

        return json(await grades());
      } catch (e) {
        return json({ error: e.message }, 500);
      } finally {
        busy = false;
      }
    }

    // Public website files.
    const names = {
        "/": "index.html",
        "/index.html": "index.html",
        "/app.mjs": "app.mjs",
        "/engine.mjs": "engine.mjs",
        "/style.css": "style.css",
        "/supabase.mjs": "supabase.mjs",
    };

    const file = names[u.pathname];

    if (!file) {
      return json({ error: "Not found" }, 404);
    }

    if (
      req.method !== "GET" &&
      req.method !== "HEAD"
    ) {
      return json(
        { error: "Method not allowed" },
        405
      );
    }

    const content = await fs.readFile(
      path.join(root, "public", file)
    );

    const contentType = file.endsWith(".html")
      ? "text/html; charset=utf-8"
      : file.endsWith(".css")
        ? "text/css; charset=utf-8"
        : "text/javascript; charset=utf-8";

    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
    });

    res.end(req.method === "HEAD" ? undefined : content);
  } catch (e) {
    console.error(e);

    return json(
      {
        error: isHosted
          ? "Internal server error"
          : e.message,
      },
      500
    );
  }
});

server.listen(port, host, () => {
  console.log(`GradeSync running on ${host}:${port}`);
  console.log(
    `Mode: ${isHosted ? "Hosted demo" : "Local"}`
  );
});
