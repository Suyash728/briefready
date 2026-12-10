import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import BriefEditor from "@/components/BriefEditor";
import type { ChecklistItem, DraftBrief } from "@/lib/types";

const baseBrief: DraftBrief = {
  project_summary: "4-page marketing site",
  deliverables: ["4-page marketing site"],
  features: [],
  constraints: ["#111827"],
  timeline: "To be confirmed",
  responsibilities: "To be confirmed",
  definition_of_done: "To be confirmed",
};

const baseChecklist: ChecklistItem[] = [
  {
    id: "chk-1",
    label: "4-page marketing site",
    status: "confirmed",
    source_claim_id: "c1",
  },
  {
    id: "chk-2",
    label: "Confirm acceptance criteria",
    status: "to_be_confirmed",
  },
];

describe("BriefEditor", () => {
  it("renders To be confirmed badges and triggers edit, checklist toggle, and copy callbacks", async () => {
    const onBriefChange = vi.fn();
    const onChecklistChange = vi.fn();
    const onCopyBrief = vi.fn();
    const onCopyChecklist = vi.fn();

    render(
      <BriefEditor
        brief={baseBrief}
        checklist={baseChecklist}
        onBriefChange={onBriefChange}
        onChecklistChange={onChecklistChange}
        onCopyBrief={onCopyBrief}
        onCopyChecklist={onCopyChecklist}
      />,
    );

    expect(screen.getAllByText("To be confirmed").length).toBeGreaterThanOrEqual(3);

    const timelineInput = screen.getByLabelText("Timeline");
    await userEvent.type(timelineInput, "!");
    expect(onBriefChange).toHaveBeenCalled();

    const checkbox = screen.getByRole("checkbox", {
      name: /Mark "4-page marketing site" as confirmed/i,
    });
    await userEvent.click(checkbox);
    expect(onChecklistChange).toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Copy Brief (Markdown)" }));
    expect(onCopyBrief).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "Copy Checklist" }));
    expect(onCopyChecklist).toHaveBeenCalledTimes(1);
  });
});
