import { createRoot } from "react-dom/client";
import "./features/mosaic/mosaic.css";
import { App } from "@/app/providers";

const root = document.querySelector("#root");
if (root === null) {
  throw new Error("index.html has no #root element");
}

createRoot(root).render(<App />);
