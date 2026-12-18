import { render } from "preact";
import { App } from "./App";
// Inter ships with the app (no font requests to other sites, and it works offline).
import "@fontsource-variable/inter/wght.css";
import "./styles.css";

const root = document.getElementById("app");
if (root) {
  render(<App />, root);
}
