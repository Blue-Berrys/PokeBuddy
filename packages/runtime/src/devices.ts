import { type About, Devices, DevicesError } from "@agentherd/devices";
import { deviceStorage } from "./device-store.ts";
import type { DeviceCommand, PageEvent } from "./page.ts";
import type { Store } from "./store.ts";

export interface PhoneDevicesOptions {
  store: Store;
  about: About;
  /** The keys from the vault; undefined when there are none or they cannot be read. */
  keys: string | undefined;
  /** Saves the keys in the vault before it returns; undefined deletes them. */
  saveKeys(keys: string | undefined): void;
  post(event: PageEvent): void;
}

/** The owner's other devices. AgentHerd's own code does the work (ADR 0013). */
export class PhoneDevices {
  private readonly options: PhoneDevicesOptions;
  private readonly devices: Devices;
  private keys: string | undefined;

  constructor(options: PhoneDevicesOptions) {
    this.options = options;
    this.keys = options.keys;
    this.devices = new Devices({
      storage: deviceStorage(options.store),
      secrets: {
        get: () => this.keys,
        set: (_account, keys) => this.keep(keys),
        delete: () => this.keep(undefined),
      },
      about: () => options.about,
      changed: () => this.show(),
      audit: () => {},
    });
  }

  private keep(keys: string | undefined): void {
    this.keys = keys;
    this.options.saveKeys(keys);
  }

  start(): Promise<void> {
    return this.devices.start();
  }

  stop(): Promise<void> {
    return this.devices.stop();
  }

  async command(command: DeviceCommand): Promise<void> {
    switch (command.name) {
      case "devices":
        return this.show();
      case "device.join":
        try {
          return await this.devices.joinPairing(command.link.trim());
        } catch (error) {
          if (!(error instanceof DevicesError) || error.problem !== "bad-link") throw error;
          return this.options.post({ type: "problem", problem: "bad-link", detail: "" });
        }
      case "device.cancel":
        return this.devices.cancelPairing();
      case "device.leave":
        return this.devices.leave();
    }
  }

  private show(): void {
    const view = this.devices.view();
    const lost = view.state !== "off" && this.keys === undefined;
    this.options.post({ type: "devices", devices: lost ? { ...view, problem: "no-keys" } : view });
  }
}
