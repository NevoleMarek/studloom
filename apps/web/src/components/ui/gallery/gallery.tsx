import type { ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { List, ListItem } from "@/components/ui/list";
import { Page } from "@/components/ui/page";
import { Spinner } from "@/components/ui/spinner";
import { Heading, Text } from "@/components/ui/text";
import { TextLink } from "@/components/ui/text-link";

export function Gallery() {
  return (
    <Page className="grid max-w-none lg:grid-cols-2">
      <Panel mode="light" />
      <Panel mode="dark" />
    </Page>
  );
}

// Each panel forces its theme with the .light or .dark class from src/index.css.
const panelThemes = {
  light: "light min-w-0 bg-background text-foreground",
  dark: "dark min-w-0 bg-background text-foreground",
};

function Panel({ mode }: { mode: "light" | "dark" }) {
  return (
    <div className={panelThemes[mode]}>
      <section aria-label={`${mode} theme`} className="flex flex-col gap-6 p-6">
        <Heading level={1}>Component gallery ({mode})</Heading>
        <Showcase title="Button">
          <Button>Default</Button>
          <Button variant="secondary">Secondary</Button>
          <Button size="sm">Default small</Button>
          <Button variant="secondary" size="sm">
            Secondary small
          </Button>
          <Button disabled>Default disabled</Button>
          <Button variant="secondary" disabled>
            Secondary disabled
          </Button>
          <Button loading>Default loading</Button>
          <Button variant="secondary" loading>
            Secondary loading
          </Button>
        </Showcase>
        <Showcase title="Input">
          <Input label="Default" placeholder="Placeholder" />
          <Input label="Filled" defaultValue="Some text" />
          <Input label="Invalid" defaultValue="" error="Enter a value." />
          <Input label="Disabled" defaultValue="Read only" disabled />
        </Showcase>
        <Showcase title="Text and Heading">
          <Heading level={1}>Heading 1</Heading>
          <Heading level={2}>Heading 2</Heading>
          <Text>Body text.</Text>
          <Text tone="muted">Muted body text.</Text>
          <Text>
            A long word wraps:
            Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft
          </Text>
        </Showcase>
        <Showcase title="TextLink">
          <TextLink to="/">A text link</TextLink>
        </Showcase>
        <Showcase title="Card">
          <Card>
            <Heading level={2}>Card title</Heading>
            <Text tone="muted">Card content.</Text>
          </Card>
        </Showcase>
        <Showcase title="List">
          <List>
            <ListItem>First entry</ListItem>
            <ListItem>
              <TextLink to="/">Linked entry</TextLink>
            </ListItem>
            <ListItem>Third entry</ListItem>
          </List>
        </Showcase>
        <Showcase title="Alert">
          <Alert>Something went wrong.</Alert>
        </Showcase>
        <Showcase title="EmptyState">
          <EmptyState title="Nothing here yet" description="Add the first entry." />
        </Showcase>
        <Showcase title="Spinner">
          <Spinner size="sm" label="Loading, small" />
          <Spinner label="Loading" />
        </Showcase>
      </section>
    </div>
  );
}

function Showcase({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <Heading level={2}>{title}</Heading>
      <div className="flex flex-col items-start gap-2">{children}</div>
    </section>
  );
}
