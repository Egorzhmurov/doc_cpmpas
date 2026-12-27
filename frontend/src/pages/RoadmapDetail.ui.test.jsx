import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import client from "../api/client.js";
import RoadmapDetail from "./RoadmapDetail.jsx";
import { loadRoadmapProgress, saveRoadmapProgress } from "../services/progress.js";

vi.mock("../api/client.js", () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
  errorMessage: (error) => error.message,
}));
vi.mock("../context/AuthContext.jsx", () => ({
  useAuth: () => ({ user: { id: 1 }, loading: false }),
}));
vi.mock("../services/progress.js", () => ({
  loadRoadmapProgress: vi.fn(),
  saveRoadmapProgress: vi.fn(),
}));

const roadmap = {
  id: 7, user_id: 1, title: "Learn", category: "General", difficulty: "beginner",
  is_public: false, steps: [{ id: 8, title: "First step", status: "in_progress", estimated_minutes: 30, position: 0 }],
};

beforeEach(() => {
  vi.clearAllMocks();
  client.get.mockResolvedValue({ data: roadmap });
});
afterEach(cleanup);

it("updates progress immediately and rolls back a failed status save", async () => {
  let rejectSave;
  client.patch.mockReturnValue(new Promise((_, reject) => { rejectSave = reject; }));
  render(<MemoryRouter initialEntries={["/roadmaps/7"]}><Routes><Route path="/roadmaps/:id" element={<RoadmapDetail />} /></Routes></MemoryRouter>);
  const status = await screen.findByRole("button", { name: /in progress: first step/i });
  fireEvent.click(status);
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
  rejectSave(new Error("Save failed"));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Save failed"));
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
  expect(screen.getByRole("button", { name: /in progress: first step/i })).toBeTruthy();
});

it("opens step resources in the current browsing context", async () => {
  client.get.mockResolvedValue({ data: {
    ...roadmap,
    steps: [{ ...roadmap.steps[0], resource_url: "https://example.com/guide" }],
  } });
  render(<MemoryRouter initialEntries={["/roadmaps/7"]}><Routes><Route path="/roadmaps/:id" element={<RoadmapDetail />} /></Routes></MemoryRouter>);
  const link = await screen.findByRole("link", { name: /open resource/i });
  expect(link.getAttribute("href")).toBe("https://example.com/guide");
  expect(link.getAttribute("target")).toBeNull();
});

it("shows and saves personal progress on another user's public roadmap", async () => {
  client.get.mockResolvedValue({ data: { ...roadmap, user_id: 2, is_public: true } });
  loadRoadmapProgress.mockResolvedValue([{ step_id: 8, status: "done" }]);
  saveRoadmapProgress.mockResolvedValue();
  render(<MemoryRouter initialEntries={["/roadmaps/7"]}><Routes><Route path="/roadmaps/:id" element={<RoadmapDetail />} /></Routes></MemoryRouter>);
  const status = await screen.findByRole("button", { name: /done: first step/i });
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
  fireEvent.click(status);
  await waitFor(() => expect(saveRoadmapProgress).toHaveBeenCalledWith("7", 8, "todo"));
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
  expect(client.patch).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: /edit first step/i })).toBeNull();
});
