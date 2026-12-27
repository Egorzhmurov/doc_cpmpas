import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import client from "../api/client.js";
import Home from "./Home.jsx";

vi.mock("../api/client.js", () => ({
  default: { get: vi.fn().mockResolvedValue({ data: [] }) },
  errorMessage: (error) => error.message,
  tokenKey: "doc-compass-token",
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("offers the analyzer for a pasted URL and passes it without searching the public feed", async () => {
  function Destination() {
    const { state } = useLocation();
    return <p>Analyzer URL: {state.documentationUrl}</p>;
  }
  render(<MemoryRouter initialEntries={["/"]}><Routes><Route path="/" element={<Home />} /><Route path="/analyzer" element={<Destination />} /></Routes></MemoryRouter>);
  await waitFor(() => expect(client.get).toHaveBeenCalledTimes(1));
  fireEvent.change(screen.getByLabelText("Search roadmaps"), { target: { value: "https://react.dev/learn" } });
  expect(screen.getByText(/This search is for existing roadmaps/)).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(client.get).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("link", { name: /open it in the document analyzer/i }));
  expect(screen.getByText("Analyzer URL: https://react.dev/learn")).toBeTruthy();
});

it("starts analysis from the documentation URL form", () => {
  function Destination() {
    const { state } = useLocation();
    return <p>{state.autoAnalyze ? `Analyzing ${state.documentationUrl}` : "Not started"}</p>;
  }
  render(<MemoryRouter initialEntries={["/"]}><Routes><Route path="/" element={<Home />} /><Route path="/analyzer" element={<Destination />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://react.dev/learn" } });
  fireEvent.click(screen.getByRole("button", { name: /build roadmap/i }));
  expect(screen.getByText("Analyzing https://react.dev/learn")).toBeTruthy();
});
