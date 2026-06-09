import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import ListenApp from "./ListenApp";
import "./index.css";

const isListen =
  window.location.pathname === "/listen" ||
  window.location.pathname.endsWith("/listen");

createRoot(document.getElementById("root")!).render(
  <StrictMode>{isListen ? <ListenApp /> : <App />}</StrictMode>,
);
