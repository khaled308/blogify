// A small closed-loop load generator for the read paths, so before/after numbers
// come from the same client on the same machine.
//
//   node bench/load.mjs --base-url http://127.0.0.1:8099 --duration 15 --concurrency 20
//   node bench/load.mjs --base-url http://127.0.0.1:8099 --once
//
// The mix is fixed: the feed, a post detail page, and one profile.
import http from "node:http";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};

const baseUrl = flag("base-url", "http://127.0.0.1:8099");
const duration = Number(flag("duration", 15));
const concurrency = Number(flag("concurrency", 20));
const warmup = Number(flag("warmup", 5));
const once = args.includes("--once");
const cookie = flag("cookie", "");

const seedInfo = JSON.parse(
  process.env.SEED_INFO ? JSON.stringify(JSON.parse(process.env.SEED_INFO)) : "{}"
);
const hotPostId = Number(flag("hot-id", seedInfo.hotPostId || 1));
const totalPosts = Number(flag("posts", seedInfo.posts || 1000));

const agent = new http.Agent({ keepAlive: true, maxSockets: concurrency });

const paths = () => {
  const roll = Math.random();
  if (roll < 0.7) return "/api/post";
  if (roll < 0.9) return `/api/post/${hotPostId}`;
  // A recent post, so the detail page is not always the same row.
  return `/api/post/${Math.max(1, totalPosts - Math.floor(Math.random() * 50))}`;
};

const request = (path) =>
  new Promise((resolve, reject) => {
    const started = process.hrtime.bigint();
    const req = http.get(
      `${baseUrl}${path}`,
      { agent, headers: cookie ? { cookie } : {} },
      (res) => {
        let bytes = 0;
        res.on("data", (chunk) => {
          bytes += chunk.length;
        });
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            bytes,
            ms: Number(process.hrtime.bigint() - started) / 1e6,
          });
        });
      }
    );
    req.on("error", reject);
    req.setTimeout(60000, () => req.destroy(new Error("timeout")));
  });

const percentile = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];

const run = async (seconds) => {
  const results = [];
  const until = Date.now() + seconds * 1000;
  const worker = async () => {
    while (Date.now() < until) {
      try {
        results.push(await request(paths()));
      } catch (error) {
        results.push({ status: 0, bytes: 0, ms: 0, error: error.message });
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return results;
};

const summarise = (results, seconds) => {
  const ok = results.filter((r) => r.status >= 200 && r.status < 400);
  const latencies = ok.map((r) => r.ms).sort((a, b) => a - b);
  const bytes = ok.reduce((sum, r) => sum + r.bytes, 0);
  return {
    requests: results.length,
    ok: ok.length,
    errors: results.length - ok.length,
    rps: Number((results.length / seconds).toFixed(1)),
    p50_ms: Number(percentile(latencies, 50).toFixed(1)),
    p95_ms: Number(percentile(latencies, 95).toFixed(1)),
    p99_ms: Number(percentile(latencies, 99).toFixed(1)),
    avg_ms: Number((latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(1)),
    avg_kb_per_response: Number((bytes / ok.length / 1024).toFixed(1)),
    mb_per_second: Number((bytes / 1024 / 1024 / seconds).toFixed(2)),
  };
};

const main = async () => {
  if (once) {
    const sizes = {};
    for (const path of ["/api/post", `/api/post/${hotPostId}`, "/api/profile/1"]) {
      const result = await request(path);
      sizes[path] = { status: result.status, kb: Number((result.bytes / 1024).toFixed(1)), ms: Number(result.ms.toFixed(1)) };
    }
    console.log(JSON.stringify({ single_request: sizes }, null, 2));
    return;
  }

  await run(warmup);
  const started = Date.now();
  const results = await run(duration);
  const seconds = (Date.now() - started) / 1000;
  console.log(
    JSON.stringify(
      { base_url: baseUrl, concurrency, duration_s: Number(seconds.toFixed(1)), ...summarise(results, seconds) },
      null,
      2
    )
  );
};

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  }
);
