import { AppError } from "@api/app/errors";

export class OversizedImageError extends AppError {
  public constructor() {
    super(413, "Image must contain at most 16 million pixels.");
    this.name = "OversizedImageError";
  }
}
