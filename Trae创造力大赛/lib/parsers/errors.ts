export class ParseFailedError extends Error {
  constructor() {
    super("parse failed");
    this.name = "ParseFailedError";
  }
}

export class TooManyPagesError extends Error {
  constructor() {
    super("too many pages");
    this.name = "TooManyPagesError";
  }
}

export class NoTextLayerError extends Error {
  constructor() {
    super("no text layer");
    this.name = "NoTextLayerError";
  }
}
