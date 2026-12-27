import test from "node:test";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { once } from "node:events";
import { fetchDocument } from "../src/document-fetch.js";
import { parseUrl } from "../src/parser.js";

test("fetch validates DNS, pins the selected public address, and rechecks every redirect", async (t) => {
  const fixture = createServer((req, res) => {
    if (req.url === "/redirect") { res.writeHead(302, { location: "http://internal.example/private" }); res.end(); return; }
    if (req.url === "/large") { res.writeHead(200, { "content-type": "text/html" }); res.end("a".repeat(2 * 1024 * 1024 + 1)); return; }
    if (req.url === "/file") { res.writeHead(200, { "content-type": "application/pdf" }); res.end("not html"); return; }
    if (req.url === "/slow") return;
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<title>Docs &amp; More</title><body><nav>ignore</nav><main><h1 id='intro'>Hello <em>world</em></h1><p>Important text</p><script>noise</script></main></body>");
  }).listen(0, "127.0.0.1");
  await once(fixture, "listening");
  t.after(() => new Promise((resolve) => fixture.close(resolve)));
  let calls = 0;
  const dependencies = {
    lookup: async (host) => {
      calls++;
      return [{ address: host === "internal.example" ? "127.0.0.1" : "93.184.216.34", family: 4 }];
    },
    requestHttp: (target, options, callback) => {
      options.lookup(target.hostname, {}, (error, address, family) => {
        assert.ifError(error);
        assert.equal(address, "93.184.216.34");
        assert.equal(family, 4);
      });
      return request(`http://127.0.0.1:${fixture.address().port}${target.pathname}`, { ...options, lookup: undefined }, callback);
    },
  };
  const parsed = await parseUrl("http://docs.example/docs", dependencies);
  assert.equal(calls, 1);
  assert.equal(parsed.title, "Docs & More");
  assert.deepEqual(parsed.headings, [{ level: 1, text: "Hello world", anchor: "intro" }]);
  assert.equal(parsed.text, "Hello worldImportant text");
  await assert.rejects(fetchDocument("http://docs.example/redirect", dependencies), /public IP/);
  await assert.rejects(fetchDocument("http://docs.example/large", dependencies), /2 MiB/);
  await assert.rejects(fetchDocument("http://docs.example/file", dependencies), /must return HTML/);
  await assert.rejects(fetchDocument("http://docs.example/slow", { ...dependencies, signal: AbortSignal.timeout(100) }), /timed out/);
});

test("rejects private, mixed, mapped and special IPs and URL credentials before connecting", async () => {
  for (const address of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "100.64.0.1", "::1", "::7f00:1", "::ffff:127.0.0.1", "64:ff9b::a00:1", "2002:7f00:1::"]) {
    const url = address.includes(":") ? `http://[${address}]/` : `http://${address}/`;
    await assert.rejects(fetchDocument(url), /public IP/);
  }
  await assert.rejects(fetchDocument("http://name:password@example.com/"), /without credentials/);
  await assert.rejects(fetchDocument("http://example.com:8080/"), /port 80 or 443/);
  let called = false;
  await assert.rejects(fetchDocument("http://docs.example/", {
    lookup: async () => [{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.1", family: 4 }],
    requestHttp: () => { called = true; },
  }), /public IP/);
  assert.equal(called, false);
});
