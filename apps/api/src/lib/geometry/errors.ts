import { AppError } from "@api/app/errors";

export class GeometryError extends AppError {
  public override name = "GeometryError";
  public constructor(message: string) {
    super(422, message);
  }
}
