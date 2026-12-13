import { GenerationError } from "./errors";

export class PlacementSearchLimitError extends GenerationError {
  public constructor(detail: string) {
    super(detail);
    this.name = "PlacementSearchLimitError";
  }
}
