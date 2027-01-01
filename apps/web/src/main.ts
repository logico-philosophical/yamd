import "@yamd/tags/styles.css";
import "katex/dist/katex.min.css";
import { mount } from "svelte";
import App from "./App.svelte";
import "./app.css";

const target = document.getElementById("app");
if (target != null) {
  mount(App, { target });
}
