import type { ToolDeclaration, ToolSource } from "./declaration.ts";

export interface CatalogEntry {
  declaration: ToolDeclaration;
  source: ToolSource;
}

/** All tools of every source that exist on this platform and are not turned off. */
export class ToolCatalog {
  private readonly sources: readonly ToolSource[];
  private readonly platform: string;
  private readonly isOn: (tool: string) => boolean;

  constructor(sources: readonly ToolSource[], platform: string, isOn: (tool: string) => boolean = () => true) {
    this.sources = sources;
    this.platform = platform;
    this.isOn = isOn;
  }

  /** A name two sources share stays with the first. */
  entries(): Map<string, CatalogEntry> {
    const entries = new Map<string, CatalogEntry>();
    for (const source of this.sources) {
      for (const declaration of source.list()) {
        if (!declaration.platforms.includes(this.platform) || !this.isOn(declaration.name)) continue;
        if (!entries.has(declaration.name)) entries.set(declaration.name, { declaration, source });
      }
    }
    return entries;
  }
}
