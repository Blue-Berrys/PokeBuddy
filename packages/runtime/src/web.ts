import type { Prepared, ToolCall, ToolDeclaration, ToolOutcome, ToolSource } from "@pokebuddy/tools";
import type { Store } from "./store.ts";
import { bingResults, duckResults, getPage, pageText, type SearchResult, soResults } from "./web-page.ts";

const MAX_RESULTS = 10;
const MAX_TEXT = 8_000;

interface Engine {
  name: string;
  url: string;
  parse(html: string): SearchResult[];
}

/** Engines of one row are asked together. The next row is asked when they find nothing. */
const ENGINES: Engine[][] = [
  [
    { name: "Bing", url: "https://www.bing.com/search?q=", parse: bingResults },
    { name: "360", url: "https://www.so.com/s?q=", parse: soResults },
  ],
  // It cannot be reached from every network.
  [{ name: "DuckDuckGo", url: "https://html.duckduckgo.com/html/?q=", parse: duckResults }],
];

/** The same link with or without its scheme and last slash. */
const bare = (link: string): string => link.replace(/^https?:\/\//i, "").replace(/\/$/, "").toLowerCase();

/** Search and read the web. Both only read, and send nothing of the owner but the words of the search. */
export class WebSource implements ToolSource {
  private readonly store: Store;
  private readonly declarations: ToolDeclaration[];
  private readonly ask: (call: ToolCall, question: string) => Promise<Prepared>;
  private readonly get: typeof getPage;
  /** Links that searches found since the app started. */
  private readonly found = new Set<string>();

  constructor(
    store: Store,
    declarations: ToolDeclaration[],
    ask: (call: ToolCall, question: string) => Promise<Prepared>,
    get: typeof getPage = getPage,
  ) {
    this.store = store;
    this.declarations = declarations;
    this.ask = ask;
    this.get = get;
  }

  list(): ToolDeclaration[] {
    return this.declarations;
  }

  async prepare(call: ToolCall): Promise<Prepared> {
    const { query, url } = call.input as { query: string; url: string };
    if (call.tool === "web.search") return this.ask(call, query);
    if (!URL.canParse(url)) return { ok: false, reason: "This is not a link" };
    // A page could talk the model into a link that carries the owner's words away.
    if (!this.isKnown(url)) return { ok: false, reason: "Only links from web_search or from the owner can be read. Search first" };
    return this.ask(call, url);
  }

  async run(call: ToolCall): Promise<ToolOutcome> {
    const { query, url } = call.input as { query: string; url: string };
    try {
      return call.tool === "web.search" ? await this.search(query) : await this.read(url);
    } catch (error) {
      return { ok: false, text: reasonOf(error) };
    }
  }

  private isKnown(url: string): boolean {
    const link = bare(url);
    if (this.found.has(link)) return true;
    // The owner agreed to the task of a report on its card.
    if (this.store.schedules().some(({ task }) => task?.toLowerCase().includes(link))) return true;
    const conversation = this.store.newestConversation();
    if (conversation === null) return false;
    return this.store.wordsAfter(conversation, 0).some(({ role, text }) => role === "owner" && text.toLowerCase().includes(link));
  }

  private async search(query: string): Promise<ToolOutcome> {
    const problems: string[] = [];
    for (const row of ENGINES) {
      const lists = await Promise.all(
        row.map(async ({ name, url, parse }) => {
          try {
            const results = parse((await this.get(url + encodeURIComponent(query))).text);
            if (results.length === 0) problems.push(`${name}: nothing found`);
            return results;
          } catch (error) {
            problems.push(`${name}: ${reasonOf(error)}`);
            return [];
          }
        }),
      );
      const results = mixed(lists);
      if (results.length === 0) continue;
      for (const { url } of results) this.found.add(bare(url));
      return { ok: true, text: results.map((r, index) => `${index + 1}. ${r.title}\n${r.url}\n${r.snippet}`.trim()).join("\n") };
    }
    return { ok: false, text: problems.join("; ") };
  }

  private async read(link: string): Promise<ToolOutcome> {
    const page = await this.get(link);
    const { title, text } = /html/i.test(page.type) || page.type === "" ? pageText(page.text) : { title: "", text: page.text.trim() };
    if (text === "") return { ok: false, text: "The page has no text without running its scripts. Try another result" };
    const more = text.length > MAX_TEXT ? `\n… (${text.length - MAX_TEXT} more characters)` : "";
    return { ok: true, text: `${title}\n${page.url}\n\n${text.slice(0, MAX_TEXT)}${more}`.trim() };
  }
}

/** The best of every list first, each link once. */
function mixed(lists: SearchResult[][]): SearchResult[] {
  const results = new Map<string, SearchResult>();
  for (let rank = 0; rank < MAX_RESULTS; rank += 1) {
    for (const list of lists) {
      const result = list[rank];
      if (result !== undefined && !results.has(bare(result.url))) results.set(bare(result.url), result);
    }
  }
  return [...results.values()].slice(0, MAX_RESULTS);
}

/** Failed connections to several addresses have an empty message, but a code. */
function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.message || String((error as NodeJS.ErrnoException).code ?? error.name);
}
