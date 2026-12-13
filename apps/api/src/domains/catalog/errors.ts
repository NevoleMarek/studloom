import { AppError } from "@api/app/errors";

export class CatalogQueryError extends AppError {
  public constructor(message: string) {
    super(422, message);
  }
}
export function artworkNotFound() {
  return new AppError(404, "Artwork not found for this catalog version");
}
