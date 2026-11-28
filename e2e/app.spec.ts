import { expect, test, type Page } from "@playwright/test";
import { addDays, todayLocal } from "../lib/dates";
import { installMockApi } from "./mock-api";

const PASSWORD = "correct-horse";

async function signIn(page: Page, password = PASSWORD) {
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

function tileValue(page: Page, label: string) {
  return page.locator(".tile", { hasText: label }).locator("dd");
}

test("rejects a wrong password, then signs in", async ({ page }) => {
  await installMockApi(page, { leads: [{ company: "Acme Corp" }] });
  await page.goto("/");

  await expect(page.getByLabel("Password")).toBeVisible();
  await signIn(page, "wrong-password");
  await expect(page.getByRole("alert")).toHaveText("Incorrect password.");

  await signIn(page);
  await expect(page.getByRole("link", { name: "Download backup (CSV)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Add company" })).toBeVisible();
});

test("shows summary tiles from the loaded leads", async ({ page }) => {
  await installMockApi(page, {
    leads: [
      { company: "Acme Corp", status: "Sent" },
      { company: "Beta Ltd", status: "Replied" },
      { company: "Gamma Co", status: "Not sent" },
    ],
  });
  await page.goto("/");
  await signIn(page);

  await expect(tileValue(page, "Companies")).toHaveText("3");
  await expect(tileValue(page, "Messaged")).toHaveText("2");
  await expect(tileValue(page, "Replied")).toHaveText("1");
  await expect(tileValue(page, "Reply rate")).toHaveText("50%");
});

test("marks overdue follow-ups as due", async ({ page }) => {
  await installMockApi(page, {
    leads: [
      { company: "Overdue Co", status: "Sent", nextOn: "2000-01-01", sentOn: "1999-12-20" },
      { company: "Later Co", status: "Sent", nextOn: "2999-01-01", sentOn: "2000-01-01" },
    ],
  });
  await page.goto("/");
  await signIn(page);

  const overdue = page.getByRole("row", { name: /Overdue Co/ });
  const later = page.getByRole("row", { name: /Later Co/ });
  await expect(overdue).toContainText("(due)");
  await expect(later).not.toContainText("(due)");
});

test("saving Sent fills date sent and a three day follow-up", async ({ page }) => {
  await installMockApi(page, { leads: [{ company: "Fresh Co", status: "Not sent" }] });
  await page.goto("/");
  await signIn(page);

  const row = page.getByRole("row", { name: /Fresh Co/ });
  await row.getByLabel("Status for Fresh Co").selectOption("Sent");

  const today = todayLocal();
  await expect(row).toContainText(today);
  await expect(row).toContainText(addDays(today, 3));
  await expect(tileValue(page, "Messaged")).toHaveText("1");
});

test("search narrows the list on the server", async ({ page }) => {
  await installMockApi(page, {
    leads: [{ company: "Acme Corp" }, { company: "Beta Ltd" }],
  });
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("row", { name: /Acme Corp/ })).toBeVisible();

  await page.getByRole("searchbox", { name: "Search" }).fill("Beta");
  await expect(page.getByRole("row", { name: /Acme Corp/ })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Beta Ltd/ })).toBeVisible();
});

test("delete needs two clicks", async ({ page }) => {
  await installMockApi(page, { leads: [{ company: "Short Lived Co" }] });
  await page.goto("/");
  await signIn(page);

  const row = page.getByRole("row", { name: /Short Lived Co/ });
  await row.getByRole("button", { name: "Delete Short Lived Co" }).click();
  await expect(row.getByRole("button", { name: "Confirm deleting Short Lived Co" })).toBeVisible();
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: "Confirm deleting Short Lived Co" }).click();
  await expect(page.getByRole("row", { name: /Short Lived Co/ })).toHaveCount(0);
  await expect(page.getByText("No companies match this view yet.")).toBeVisible();
});

test("adds a company with a quick follow-up date", async ({ page }) => {
  await installMockApi(page, { leads: [] });
  await page.goto("/");
  await signIn(page);

  await page.getByRole("button", { name: "+ Add company" }).click();
  const dialog = page.getByRole("dialog", { name: "Add company" });
  await expect(dialog).toBeVisible();

  await dialog.getByLabel("Company *").fill("New Prospect");
  await dialog.getByLabel("Phone or email").fill("hello@newprospect.test");
  await dialog.getByRole("button", { name: "+7" }).click();
  await expect(dialog.getByLabel("Next follow-up", { exact: true })).toHaveValue(
    addDays(todayLocal(), 7),
  );

  await dialog.getByRole("button", { name: "Add company" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("row", { name: /New Prospect/ })).toContainText(
    "hello@newprospect.test",
  );
});

test("imports a CSV after a preview and can undo a replace", async ({ page }) => {
  await installMockApi(page, { leads: [{ company: "Old Co" }] });
  await page.goto("/");
  await signIn(page);

  const csv = "Name,Phone,Status\nBeta Ltd,+1 555 0100,Not sent\nGamma Co,,sent\n, ignored,\n";

  await page.getByRole("button", { name: "Import CSV" }).click();
  const dialog = page.getByRole("dialog", { name: "Import CSV" });
  await dialog.getByLabel("CSV file").setInputFiles({
    name: "leads.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf8"),
  });

  await expect(dialog.getByText("Found 2 companies, 1 skipped")).toBeVisible();
  await dialog.getByRole("button", { name: "Add to my list" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Beta Ltd/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Old Co/ })).toBeVisible();

  // Replace, then undo it.
  await page.getByRole("button", { name: "Import CSV" }).click();
  const replaceDialog = page.getByRole("dialog", { name: "Import CSV" });
  await replaceDialog.getByLabel("CSV file").setInputFiles({
    name: "leads.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Company\nZeta Inc\n", "utf8"),
  });
  await expect(replaceDialog.getByText("Found 1 companies, 0 skipped")).toBeVisible();
  await replaceDialog.getByRole("button", { name: "Replace everything" }).click();
  await expect(replaceDialog).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Old Co/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("row", { name: /Old Co/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Zeta Inc/ })).toHaveCount(0);
});

test("remembers the dark theme", async ({ page }) => {
  await installMockApi(page, { leads: [] });
  await page.goto("/");
  await signIn(page);

  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Light mode" })).toBeVisible();
});

test("reminds the owner when the backup is old", async ({ page }) => {
  await installMockApi(page, { leads: [{ company: "Acme Corp" }], lastBackupOn: "2000-01-01" });
  await page.goto("/");
  await signIn(page);

  await expect(page.getByText(/Last backup was 2000-01-01/)).toBeVisible();
});

test("undoes a replace and a delete-all until every row is back", async ({ page }) => {
  await installMockApi(page, {
    leads: [{ company: "Old Co", reach: "+1 555 0100" }, { company: "Second Co" }],
  });
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("row", { name: /Old Co/ })).toBeVisible();

  // Listen from here on: the signed-out probe on first load answers 401 by design.
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  // Replace the list through an import.
  await page.getByRole("button", { name: "Import CSV" }).click();
  const importDialog = page.getByRole("dialog", { name: "Import CSV" });
  await importDialog.getByLabel("CSV file").setInputFiles({
    name: "leads.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Company\nZeta Inc\n", "utf8"),
  });
  await expect(importDialog.getByText("Found 1 companies, 0 skipped")).toBeVisible();
  await importDialog.getByRole("button", { name: "Replace everything" }).click();

  await expect(page.getByRole("row", { name: /Old Co/ })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Zeta Inc/ })).toBeVisible();
  await expect(page.getByText("Your list was replaced by an import")).toBeVisible();

  // Delete all, which needs the typed word.
  await page.getByRole("button", { name: "Delete all companies" }).click();
  const deleteDialog = page.getByRole("dialog", { name: "Delete all companies" });
  const confirm = deleteDialog.getByRole("button", { name: "Delete all" });
  await expect(confirm).toBeDisabled();
  await deleteDialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await expect(confirm).toBeEnabled();
  await confirm.click();

  await expect(deleteDialog).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Zeta Inc/ })).toHaveCount(0);
  await expect(page.getByText("All companies were deleted")).toBeVisible();

  // Undo the delete, then the replace.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("row", { name: /Zeta Inc/ })).toBeVisible();
  await expect(page.getByText("Your list was replaced by an import")).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("row", { name: /Old Co/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Second Co/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);

  expect(consoleErrors).toEqual([]);
});
