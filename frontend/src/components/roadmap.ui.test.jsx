import React, { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ProgressBar from "./ProgressBar.jsx";
import StepItem from "./StepItem.jsx";
import StepModal from "./StepModal.jsx";

afterEach(cleanup);

describe("roadmap steps", () => {
  it("cycles status and updates progress immediately", () => {
    function Example() {
      const [step, setStep] = useState({ id: 1, title: "Learn", status: "todo", estimated_minutes: 30 });
      return <><ProgressBar value={step.status === "done" ? 100 : 0} /><StepItem step={step} editable onStatus={(_, status) => setStep({ ...step, status })} /></>;
    }
    render(<Example />);
    fireEvent.click(screen.getByRole("button", { name: /to do: learn/i }));
    expect(screen.getByRole("button", { name: /in progress: learn/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /in progress: learn/i }));
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
    fireEvent.click(screen.getByRole("button", { name: /done: learn/i }));
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
  });

  it("submits a new step with markdown notes and the next position", () => {
    const save = vi.fn();
    render(<StepModal initialPosition={3} onSave={save} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Practice" } });
    fireEvent.change(screen.getByLabelText("Notes (Markdown)"), { target: { value: "## Remember" } });
    fireEvent.click(screen.getByRole("button", { name: "Save step" }));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ title: "Practice", notes: "## Remember", position: 3, estimated_minutes: 30 }));
  });
});
