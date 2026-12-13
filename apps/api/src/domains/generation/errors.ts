import { AppError } from "@api/app/errors";

export class GenerationError extends AppError {
  public constructor(detail: string) {
    super(422, detail);
  }
}
