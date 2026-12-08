import type { KeyValueStorage } from "../../src/db/session-repository";

export class MemoryStorage implements KeyValueStorage {
  private readonly items = new Map<string, string>();

  constructor(initial: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(initial)) this.items.set(key, value);
  }

  get length(): number {
    return this.items.size;
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  key(index: number): string | null {
    return Array.from(this.items.keys())[index] ?? null;
  }

  snapshot(): Record<string, string> {
    return Object.fromEntries(this.items);
  }
}

export class ThrowingStorage extends MemoryStorage {
  private readonly failure: "get" | "set" | "remove";

  constructor(failure: "get" | "set" | "remove", initial: Record<string, string> = {}) {
    super(initial);
    this.failure = failure;
  }

  override getItem(key: string): string | null {
    if (this.failure === "get") throw new Error("storage get failed");
    return super.getItem(key);
  }

  override setItem(key: string, value: string): void {
    if (this.failure === "set") throw new Error("storage set failed");
    super.setItem(key, value);
  }

  override removeItem(key: string): void {
    if (this.failure === "remove") throw new Error("storage remove failed");
    super.removeItem(key);
  }
}

export class SelectiveThrowingStorage extends MemoryStorage {
  private readonly failingKey: string;

  constructor(failingKey: string, initial: Record<string, string> = {}) {
    super(initial);
    this.failingKey = failingKey;
  }

  override getItem(key: string): string | null {
    if (key === this.failingKey) throw new Error("storage get failed for key");
    return super.getItem(key);
  }
}

export class CorruptingStorage extends MemoryStorage {
  private corrupted = false;

  override setItem(key: string, value: string): void {
    if (!this.corrupted) {
      this.corrupted = true;
      super.setItem(key, `${value}broken`);
      return;
    }
    super.setItem(key, value);
  }
}

export class IgnoringRemoveStorage extends MemoryStorage {
  override removeItem(_key: string): void {
    // 模拟删除未生效的异常存储。
  }
}

export class DroppingStorage extends MemoryStorage {
  override setItem(_key: string, _value: string): void {
    // 模拟写入被静默丢弃的异常存储。
  }
}
