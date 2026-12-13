import { createRouter } from "@tanstack/react-router";
import { RouteError } from "@/app/route-error";
import { routeTree } from "@/app/routeTree.gen";

export const router = createRouter({ routeTree, defaultErrorComponent: RouteError });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
