import { createFileRoute } from "@tanstack/react-router";
import { MosaicCreator } from "@/features/mosaic";

export const Route = createFileRoute("/")({ component: MosaicCreator });
