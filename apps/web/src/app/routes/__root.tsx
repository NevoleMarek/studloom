import { Outlet, createRootRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { TextLink } from "@/components/ui/text-link";

function NotFound() {
  return (
    <Page>
      <div className="flex flex-col items-start gap-3">
        <EmptyState title="Page not found" description="Nothing lives at this address." />
        <TextLink to="/">Go to the home page</TextLink>
      </div>
    </Page>
  );
}

export const Route = createRootRoute({ component: Outlet, notFoundComponent: NotFound });
