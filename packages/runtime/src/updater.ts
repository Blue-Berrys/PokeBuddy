import { createHash } from "node:crypto";
import { mkdir, open, rm } from "node:fs/promises";
import { dirname } from "node:path";
import type { UpdateView } from "./page.ts";

export interface UpdaterOptions {
  /** The version of this app, "1.2.3". */
  version: string;
  /** GitHub's address of the newest release. */
  url: string;
  /** The processor type, as in the names of the APKs. */
  abi: string;
  /** Where the APK is saved. Kotlin installs exactly this file. */
  file: string;
  post(update: UpdateView): void;
  /** Kotlin checks the package and version, then the system asks the owner. */
  install(): Promise<void>;
}

interface Asset {
  name: string;
  size: number;
  /** "sha256:<hex>", made by GitHub. */
  digest?: string | null;
  browser_download_url: string;
}

function parse(version: string): number[] {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (match === null) throw new Error(`Not a version: ${version}`);
  return match.slice(1).map(Number);
}

export function isNewer(candidate: string, current: string): boolean {
  const [a, b] = [parse(candidate), parse(current)];
  const at = a.findIndex((part, index) => part !== b[index]);
  return at !== -1 && (a[at] ?? 0) > (b[at] ?? 0);
}

/** Finds, downloads and hands over a newer APK, only when the owner asks. */
export class Updater {
  private readonly options: UpdaterOptions;
  private asset: Asset | undefined;
  private current: UpdateView;

  constructor(options: UpdaterOptions) {
    this.options = options;
    this.current = { version: options.version, state: "idle", next: "", percent: 0, error: "" };
  }

  show(): void {
    this.options.post(this.current);
  }

  async check(): Promise<void> {
    if (this.isBusy()) return;
    this.set({ state: "checking", error: "" });
    await this.guarded(async () => {
      const response = await fetch(this.options.url, {
        headers: { accept: "application/vnd.github+json", "user-agent": "PokeBuddy" },
        signal: AbortSignal.timeout(20_000),
      });
      // GitHub's answer while nothing is released.
      if (response.status === 404) return this.set({ state: "latest" });
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
      const release = (await response.json()) as { tag_name: string; assets: Asset[] };
      if (!isNewer(release.tag_name, this.options.version)) return this.set({ state: "latest" });
      this.asset = release.assets.find(({ name }) => name.endsWith(`-${this.options.abi}.apk`));
      if (this.asset === undefined) throw new Error(`${release.tag_name} has no APK for ${this.options.abi}`);
      this.set({ state: "available", next: release.tag_name.replace(/^v/, "") });
    });
  }

  async install(): Promise<void> {
    const { asset } = this;
    if (this.isBusy() || asset === undefined) return;
    this.set({ state: "downloading", percent: 0, error: "" });
    await this.guarded(async () => {
      await this.download(asset);
      await this.options.install();
      // The owner may cancel the system's question and try again.
      this.set({ state: "available" });
    });
  }

  private async download(asset: Asset): Promise<void> {
    const { file } = this.options;
    const response = await fetch(asset.browser_download_url, { headers: { "user-agent": "PokeBuddy" } });
    if (!response.ok || response.body === null) throw new Error(`The download answered ${response.status}`);
    await mkdir(dirname(file), { recursive: true });
    const hash = createHash("sha256");
    let received = 0;
    const output = await open(file, "w");
    try {
      for await (const part of response.body) {
        received += part.length;
        if (received > asset.size) break;
        hash.update(part);
        await output.writeFile(part);
        const percent = Math.floor((received / asset.size) * 100);
        if (percent !== this.current.percent) this.set({ percent });
      }
    } finally {
      await output.close();
    }
    if (received !== asset.size || `sha256:${hash.digest("hex")}` !== asset.digest) {
      await rm(file);
      throw new Error("The downloaded file is damaged");
    }
  }

  private isBusy(): boolean {
    return this.current.state === "checking" || this.current.state === "downloading";
  }

  private async guarded(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      const { message, cause } = error as Error;
      this.set({ state: "failed", error: cause instanceof Error ? `${message}: ${cause.message}` : message });
    }
  }

  private set(change: Partial<UpdateView>): void {
    this.current = { ...this.current, ...change };
    this.show();
  }
}
