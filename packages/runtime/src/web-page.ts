// Fetches public web pages and turns them into text. The parsers follow AgentHerd's lookup.ts (MIT, see NOTICE.md).
import { lookup as dnsLookup } from "node:dns";
import { type IncomingMessage, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { pipeline, type Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import iconv from "iconv-lite";

const TIMEOUT_MS = 12_000;
const MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 5;
const HEADERS = {
  // Bing's page for phones has another form, which bingResults does not read.
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
  "accept-encoding": "gzip",
};
const NOT_PUBLIC = "Only public sites can be read, not this phone or its network";

const local = new BlockList();
// 198.18.0.0/15 is missing on purpose: VPN apps give every public site an address there.
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["224.0.0.0", 3],
] as const) {
  local.addSubnet(net, bits, "ipv4");
}
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) local.addSubnet(net, bits, "ipv6");

export const isLocalAddress = (ip: string): boolean => local.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");

export interface Page {
  url: string;
  type: string;
  text: string;
}

function open(url: URL, isLocal: (ip: string) => boolean): Promise<IncomingMessage> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only http and https links can be read");
  if (url.username !== "" || url.password !== "") throw new Error("Links with a login are not read");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // An address in the link itself never reaches the lookup below.
  if (isIP(host) !== 0 && isLocal(host)) throw new Error(NOT_PUBLIC);
  // Checks the very addresses the connection uses, so the name cannot change its answer in between.
  const lookup: LookupFunction = (name, options, done) => {
    dnsLookup(name, { ...options, all: true }, (error, addresses) => {
      const first = addresses?.[0];
      if (error !== null || first === undefined) return done(error ?? new Error("The site was not found"), "");
      if (addresses.some(({ address }) => isLocal(address))) return done(new Error(NOT_PUBLIC), "");
      if (options.all) return done(null, addresses);
      done(null, first.address, first.family);
    });
  };
  const { promise, resolve, reject } = Promise.withResolvers<IncomingMessage>();
  const send = url.protocol === "https:" ? httpsRequest : httpRequest;
  send(url, { agent: false, headers: HEADERS, lookup, signal: AbortSignal.timeout(TIMEOUT_MS) }, resolve)
    .on("error", (error) => reject(error.name === "AbortError" ? new Error("The site did not answer in time") : error))
    .end();
  return promise;
}

async function readBody(response: IncomingMessage): Promise<Buffer> {
  // The pipeline passes an error on to the reader below.
  const body: Readable = response.headers["content-encoding"] === "gzip" ? pipeline(response, createGunzip(), () => {}) : response;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of body as AsyncIterable<Buffer>) {
    chunks.push(chunk);
    size += chunk.length;
    if (size >= MAX_BYTES) break;
  }
  return Buffer.concat(chunks);
}

/** Many Chinese pages are GBK, named in the header or only in the page. */
function decode(body: Buffer, type: string): string {
  const named = /charset=["']?([\w-]+)/i;
  const charset = (named.exec(type) ?? named.exec(body.toString("latin1", 0, 2_048)))?.[1] ?? "utf-8";
  // The Node on an iPhone knows no GBK, so TextDecoder cannot do this.
  return iconv.decode(body, iconv.encodingExists(charset) ? charset : "utf-8");
}

/** GET without cookies, only from public hosts, also after a redirect. */
export async function getPage(link: string, isLocal = isLocalAddress): Promise<Page> {
  let url = new URL(link);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await open(url, isLocal);
    const { statusCode = 0, headers } = response;
    if (statusCode >= 300 && statusCode < 400 && headers.location !== undefined) {
      response.destroy();
      url = new URL(headers.location, url);
      continue;
    }
    if (statusCode !== 200) {
      response.destroy();
      throw new Error(`The site answered ${statusCode}`);
    }
    const type = headers["content-type"] ?? "";
    if (type !== "" && !/^text\/|html|json|xml/i.test(type)) {
      response.destroy();
      throw new Error(`This is not a text page (${type})`);
    }
    return { url: url.href, type, text: decode(await readBody(response), type) };
  }
  throw new Error("Too many redirects");
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ensp: " ", emsp: " ", middot: "·", hellip: "…",
  mdash: "—", ndash: "–", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", laquo: "«", raquo: "»", copy: "©", yen: "¥",
};

function decodeEntities(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (whole, hex?: string, decimal?: string, name?: string) => {
    if (name !== undefined) return ENTITIES[name.toLowerCase()] ?? whole;
    const code = hex === undefined ? Number(decimal) : Number.parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

const plain = (html: string): string =>
  decodeEntities(html.replace(/<\/?(?:strong|b|em|i|span|mark)\b[^>]*>/gi, "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

/** Front pages start with long menus: five or more lines in a row of a word or two. Lines with numbers stay. */
const withoutMenus = (text: string): string => text.replace(/(?:^(?:- ?)?[^\d\n]{0,8}(?:\n|$)){5,}/gm, "");

/** The title and the readable text of an HTML page. */
export function pageText(html: string): { title: string; text: string } {
  const title = plain(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  const text = decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(script|style|noscript|svg|template|iframe|head|nav|footer)\b[\s\S]*?<\/\1>/gi, "")
      .replace(/\s+/g, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<\/(p|div|section|article|ul|ol|tr|table|pre|blockquote|h[1-6])>/gi, "\n")
      .replace(/<\/t[dh]>/gi, " ")
      .replace(/<[^>]*>/g, ""),
  )
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/(?:\n-?)+\n/g, "\n")
    .trim();
  return { title, text: withoutMenus(text).trim() || text };
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/** Bing's own links carry the real one in `u`, as base64. */
export function bingResults(html: string): SearchResult[] {
  return html.split(/<li class="b_algo\b/).slice(1).flatMap((block) => {
    const link = /<h2[^>]*>\s*<a\b[^>]*?\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(block);
    let url = decodeEntities(link?.[1] ?? "");
    const coded = /[?&]u=a1([^&]+)/.exec(url)?.[1];
    if (coded !== undefined) url = Buffer.from(coded, "base64url").toString();
    return result(url, link?.[2], /<p\b[^>]*>([\s\S]*?)<\/p>/.exec(block)?.[1]);
  });
}

/** 360 names the real link next to its own. Boxes with other searches have none. */
export function soResults(html: string): SearchResult[] {
  return html.split(/<li class="res-list\b/).slice(1).flatMap((block) => {
    const [head = "", ...rest] = block.split("</h3>");
    const link = /<a\b([^>]*)>([\s\S]*?)<\/a>/.exec(head);
    const url = /data-mdurl="([^"]+)"/.exec(link?.[1] ?? "")?.[1] ?? "";
    return result(decodeEntities(url), link?.[2], pageText(rest.join(" ")).text.slice(0, 200));
  });
}

/** DuckDuckGo's own links carry the real one in `uddg`. */
export function duckResults(html: string): SearchResult[] {
  return html.split(/<div class="result\b/).slice(1).flatMap((block) => {
    if (block.slice(0, 200).includes("result--ad")) return [];
    const link = /<a\b[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(block);
    const href = decodeEntities(link?.[1] ?? "");
    const coded = /[?&]uddg=([^&]+)/.exec(href)?.[1];
    return result(coded === undefined ? href : decodeURIComponent(coded), link?.[2], /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(block)?.[1]);
  });
}

function result(url: string, title = "", snippet = ""): SearchResult[] {
  return URL.canParse(url) && /^https?:/.test(url) && plain(title) !== "" ? [{ url, title: plain(title), snippet: plain(snippet) }] : [];
}
