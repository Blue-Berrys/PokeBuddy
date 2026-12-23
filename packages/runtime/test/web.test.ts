import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { type TestContext, test } from "node:test";
import { gzipSync } from "node:zlib";
import { Store } from "../src/store.ts";
import { WebSource } from "../src/web.ts";
import { bingResults, duckResults, getPage, isLocalAddress, pageText, soResults } from "../src/web-page.ts";

const coded = Buffer.from("https://news.example/a?x=1&y=2").toString("base64url");
const BING = `<ol><li class="b_algo" data-id><h2 class=""><a target="_blank" href="https://www.bing.com/ck/a?!&amp;&amp;u=a1${coded}&amp;ntb=1" h="ID"><strong>A股</strong>收盘</a></h2><div><p class="b_lineclamp2">沪指&#160;涨 1%</p></div></li>
<li class="b_algo"><h2><a href="https://plain.example/">Plain</a></h2></li></ol>`;

async function serve(t: TestContext, listener: RequestListener): Promise<string> {
  const server = createServer(listener).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function source(t: TestContext, get: typeof getPage) {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const web = new WebSource(store, [], async () => ({ ok: true }), get);
  const call = (tool: string, input: object) => ({ id: "1", tool, input });
  return {
    store,
    search: () => web.run(call("web.search", { query: "A股" })),
    mayRead: async (url: string) => (await web.prepare(call("web.read", { url }))).ok,
    read: (url: string) => web.run(call("web.read", { url })),
  };
}

test("search pages give the real links", () => {
  assert.deepEqual(bingResults(BING), [
    { title: "A股收盘", url: "https://news.example/a?x=1&y=2", snippet: "沪指 涨 1%" },
    { title: "Plain", url: "https://plain.example/", snippet: "" },
  ]);
  const so = `<li class="res-list" data-lazyload="1"><h3 class="res-title"><a href="https://www.so.com/link?m=x" data-mdurl="https://news.example/c?a=1&amp;b=2"><em>苹果</em>历任</a></h3><p class="res-desc">现任 CEO</p></li>
<li class="res-list"><h3><a href="https://ai.so.com/x">Other searches</a></h3></li>`;
  assert.deepEqual(soResults(so), [{ title: "苹果历任", url: "https://news.example/c?a=1&b=2", snippet: "现任 CEO" }]);
  const duck = `<div class="result results_links result--ad"><a class="result__a" href="https://ad.example">Ad</a></div>
<div class="result results_links"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fnews.example%2Fb&amp;rut=1">B</a><a class="result__snippet" href="x">about <b>B</b></a></div>`;
  assert.deepEqual(duckResults(duck), [{ title: "B", url: "https://news.example/b", snippet: "about B" }]);
});

test("a page becomes text without its scripts and menus", () => {
  const html = "<head><title>T &amp; U</title></head><body><nav>menu</nav><script>x()</script><h1>Head</h1>\n<p>one<br>two</p><ul><li>a</li><li>b</li></ul></body>";
  assert.deepEqual(pageText(html), { title: "T & U", text: "Head\none\ntwo\n- a\n- b" });
  const front = `<ul>${"<li>股票</li>".repeat(6)}</ul><p>三大指数早盘集体下跌</p>${"<p>涨 1%</p>".repeat(6)}`;
  assert.equal(pageText(front).text, `三大指数早盘集体下跌${"\n涨 1%".repeat(6)}`);
});

test("addresses of the phone and its network are local", () => {
  for (const ip of ["127.0.0.1", "10.0.2.2", "192.168.1.1", "172.31.0.1", "169.254.169.254", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:192.168.1.1"]) {
    assert(isLocalAddress(ip), ip);
  }
  for (const ip of ["1.1.1.1", "172.32.0.1", "198.18.0.5", "2606:4700::1111"]) assert(!isLocalAddress(ip), ip);
});

test("no link, name or redirect reaches the phone's network", async (t) => {
  let hits = 0;
  const base = await serve(t, (_request, response) => {
    hits += 1;
    response.writeHead(302, { location: "http://10.0.0.1/admin" }).end();
  });
  await assert.rejects(getPage(base), /Only public sites/);
  await assert.rejects(getPage(base.replace("127.0.0.1", "localhost")), /Only public sites/);
  await assert.rejects(getPage("file:///etc/hosts"), /Only http/);
  assert.equal(hits, 0);
  // Here the test server counts as public; its redirect does not.
  await assert.rejects(getPage(base, (ip) => ip !== "127.0.0.1" && isLocalAddress(ip)), /Only public sites/);
  assert.equal(hits, 1);
});

test("GBK and compressed pages are read, files are not", async (t) => {
  const base = await serve(t, (request, response) => {
    if (request.url === "/pdf") return response.writeHead(200, { "content-type": "application/pdf" }).end("%PDF");
    const gbk = Buffer.concat([Buffer.from('<meta charset="gbk"><p>'), Buffer.from([0xb2, 0xc6, 0xbe, 0xad]), Buffer.from("</p>")]);
    response.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" }).end(gzipSync(gbk));
  });
  assert.match((await getPage(base, () => false)).text, /财经/);
  await assert.rejects(getPage(`${base}/pdf`, () => false), /not a text page/);
});

test("only links from a search or from the owner are read", async (t) => {
  const { store, search, mayRead } = source(t, async (url) => ({ url, type: "text/html", text: BING }));
  assert(!(await mayRead("https://news.example/a?x=1&y=2")));
  assert.match((await search()).text, /^1\. A股收盘\nhttps:\/\/news\.example\/a\?x=1&y=2\n沪指 涨 1%/);
  assert(await mayRead("https://news.example/a?x=1&y=2"));
  assert(!(await mayRead("https://news.example/a?x=1&y=secret")));

  const id = store.createConversation();
  store.addMessage(id, { role: "user", content: "看看 Example.com/Post 写了什么", timestamp: 1 });
  assert(await mayRead("https://example.com/Post/"));
  assert(!(await mayRead("https://example.com/Post?q=secret")));
});

test("results of two engines are mixed, and one is enough", async (t) => {
  const so = (path: string) => `<li class="res-list"><h3><a data-mdurl="${path}">S</a></h3></li>`;
  let bingWorks = true;
  const { search } = source(t, async (url) => {
    if (!url.includes("bing")) return { url, type: "text/html", text: so("http://plain.example") + so("https://so.example/") };
    if (!bingWorks) throw new Error("The site answered 503");
    return { url, type: "text/html", text: BING };
  });
  const links = async () => (await search()).text.match(/https?:\S+/g);
  assert.deepEqual(await links(), ["https://news.example/a?x=1&y=2", "http://plain.example", "https://so.example/"]);
  bingWorks = false;
  assert.deepEqual(await links(), ["http://plain.example", "https://so.example/"]);
});

test("the last engine helps when the others fail, and all failing is said", async (t) => {
  const asked: string[] = [];
  const { search } = source(t, async (url) => {
    asked.push(new URL(url).hostname);
    if (!url.includes("duckduckgo")) throw new Error("The site answered 503");
    return { url, type: "text/html", text: '<div class="result"><a class="result__a" href="https://b.example">B</a></div>' };
  });
  assert.deepEqual(await search(), { ok: true, text: "1. B\nhttps://b.example" });
  assert.deepEqual(asked, ["www.bing.com", "www.so.com", "html.duckduckgo.com"]);
  const broken = source(t, async (url) => ({ url, type: "text/html", text: "" }));
  assert.deepEqual(await broken.search(), { ok: false, text: "Bing: nothing found; 360: nothing found; DuckDuckGo: nothing found" });
  assert.equal((await broken.read("https://b.example")).ok, false);
});
