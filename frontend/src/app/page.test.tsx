import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import HomePage from "./page";

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("HomePage", () => {
  it("has a labelled main landmark and intake textarea", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        status: 200,
        json: async () => ({ success: true, data: [], error: null }),
      }),
    );
    render(<HomePage />);
    expect(screen.getByRole("main", { name: "BriefReady" })).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Paste raw client email, WhatsApp, or chat message/i),
    ).toBeInTheDocument();
  });

  it("shows inline validation alert when submitting fewer than 20 characters", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        status: 200,
        json: async () => ({ success: true, data: [], error: null }),
      }),
    );
    render(<HomePage />);
    await userEvent.type(
      screen.getByLabelText(/Paste raw client email, WhatsApp, or chat message/i),
      "Too short",
    );
    await userEvent.click(screen.getByRole("button", { name: "Review Brief" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/at least 20 characters/i);
  });
});
