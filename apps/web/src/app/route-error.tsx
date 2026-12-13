import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";

export function RouteError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <Page>
      <div role="alert" className="flex flex-col items-start gap-3">
        <EmptyState
          title="The mosaic editor stopped working"
          description="Try opening the editor again. You can reopen your last saved .legoart file. Unsaved edits may be lost."
        />
        <Button
          onClick={() => {
            void router.invalidate();
            reset();
          }}
        >
          Retry editor
        </Button>
      </div>
    </Page>
  );
}
