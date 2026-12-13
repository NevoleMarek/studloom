import { AppError } from "@api/app/errors";

export class MosaicRequestError extends AppError {
  public constructor(detail: string) {
    super(422, detail);
  }
}
