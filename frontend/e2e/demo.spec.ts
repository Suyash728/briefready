import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoSeriousA11yViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blocking = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${v.impact}: ${v.id} (${v.nodes.length}) ${v.nodes.map((n) => n.html).join(" | ")} ${v.helpUrl}`,
    );
  expect(blocking, blocking.join("\n")).toEqual([]);
}

test("demo path: sample load -> review -> trace -> highlight -> edit -> copy + axe clean", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await expect(page.getByRole("main", { name: "BriefReady" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Click Sample 1 ("Vague Startup DM")
  const sampleBtn = page.getByRole("button", { name: "Vague Startup DM" });
  await expect(sampleBtn).toBeVisible({ timeout: 15_000 });
  await sampleBtn.click();

  const textarea = page.getByLabel(/Paste raw client email, WhatsApp, or chat message/i);
  await expect(textarea).toHaveValue(/modern website quickly/i);

  // Submit review
  await page.getByRole("button", { name: "Review Brief" }).click();

  // Verify trace panel shows completed nodes and Original Client Wording pane appears
  await expect(page.getByRole("complementary", { name: "Agent trace" })).toContainText(
    "synthesize_brief",
    { timeout: 20_000 },
  );
  await expect(page.getByRole("heading", { name: /Original Client Wording/i })).toBeVisible();
  await expect(page.getByLabel("Brief Readiness Score")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Click a highlighted span in the original wording pane
  await page.getByRole("button", { name: /smell highlight: modern/i }).click();

  // Switch to Editable Brief & Checklist tab and verify "To be confirmed" + inline edit
  await page.getByRole("tab", { name: "Editable Brief & Checklist" }).click();
  const timelineInput = page.getByLabel("Timeline");
  await expect(timelineInput).toHaveValue("To be confirmed");
  await timelineInput.fill("Target Feb 10 pending sign-off");
  await expect(timelineInput).toHaveValue("Target Feb 10 pending sign-off");
  await expectNoSeriousA11yViolations(page);

  // Switch to Client Questions tab and copy questions
  await page.getByRole("tab", { name: "Client Questions" }).click();
  await page.getByRole("button", { name: "Copy Client Questions" }).click();
  await expect(page.getByRole("status")).toContainText("Client questions copied to clipboard.");
  await expectNoSeriousA11yViolations(page);
});
