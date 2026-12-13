import { type BrowserContext, type Page, expect, test } from "@playwright/test";
import { paintTile, uploadPhoto } from "./mosaic-actions";

async function newEditor(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto("/");
  return page;
}

async function reopenEditor(page: Page) {
  const context = page.context();
  await page.close();
  return newEditor(context);
}

async function restoreAfterClose(page: Page) {
  const reopened = await reopenEditor(page);
  await reopened.getByRole("button", { name: "Restore previous project" }).click();
  return reopened;
}

const turnOff = "Turn off recovery and delete copy";
const turnOn = "Turn on local recovery";

async function openAdvanced(page: Page) {
  await page.getByText("Advanced settings", { exact: true }).click();
}

async function checkRecoveryDeletion(reopened: Page) {
  const privacy = await newEditor(reopened.context());
  await openAdvanced(privacy);
  await privacy.getByRole("button", { name: turnOff }).click();
  await expect(privacy.getByRole("button", { name: turnOn })).toBeVisible();
  await reopened.getByRole("radio", { name: "Green" }).check();
  await expect(reopened.getByText("Local recovery was turned off in another tab.")).toBeVisible();
  await privacy.reload();
  await openAdvanced(privacy);
  await expect(privacy.getByRole("button", { name: turnOn })).toBeVisible();
  await expect(privacy.getByRole("button", { name: "Restore previous project" })).toHaveCount(0);
}

test("restores a photo and painted stud after closing the editor, and keeps a deleted draft off across tabs", async ({
  page,
}) => {
  await uploadPhoto(page);
  await paintTile(page);

  const reopened = await restoreAfterClose(page);
  await reopened.getByRole("tab", { name: "Brush" }).click();
  await expect(reopened.getByRole("gridcell")).toHaveAccessibleName("Row 1, column 1: Tile");
  await checkRecoveryDeletion(reopened);
});

async function replaceOfferedProject(page: Page) {
  const replacement = await reopenEditor(page);
  await expect(replacement.getByRole("button", { name: "Restore previous project" })).toBeVisible();
  await replacement.getByRole("radio", { name: "48 × 48" }).check();
  await replacement.getByRole("button", { name: "Keep current project" }).click();
  await expect(replacement.getByRole("button", { name: "Keep current project" })).toHaveCount(0);
  return restoreAfterClose(replacement);
}

test("the last committed edit survives immediate tab close, and a previous draft can be replaced", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText(turnOff, { exact: true })).toBeAttached();
  await page.getByRole("radio", { name: "Green" }).check();

  const restored = await restoreAfterClose(page);
  await expect(restored.getByRole("radio", { name: "Green" })).toBeChecked();
  const replaced = await replaceOfferedProject(restored);
  await expect(replaced.getByRole("radio", { name: "48 × 48" })).toBeChecked();
});

async function openSavedDraftWithoutEditing(owner: Page) {
  await owner.goto("/");
  await expect(owner.getByText(turnOff, { exact: true })).toBeAttached();
  await owner.getByRole("radio", { name: "Green" }).check();
  await expect.poll(async () => storedVersion(owner)).toBeDefined();
  const viewer = await newEditor(owner.context());
  await viewer.getByRole("button", { name: "Restore previous project" }).click();
  await expect(viewer.getByRole("radio", { name: "Green" })).toBeChecked();
  await expect(viewer.getByText(turnOff, { exact: true })).toBeAttached();
  return viewer;
}

test("viewing a draft leaves its owner's edits active, and a conflicting edit explains why recovery paused", async ({
  page,
}) => {
  const viewer = await openSavedDraftWithoutEditing(page);
  await changeAndWaitForCommit(page, "48 × 48");
  await viewer.getByRole("radio", { name: "White" }).check();
  await expect(viewer.getByRole("button", { name: "Keep current project" })).toBeVisible();
  const conflict = viewer.getByText("The recovery copy changed in another tab.");
  await expect(conflict).toBeVisible();
  await viewer.getByRole("button", { name: "Keep current project" }).click();
  await expect(conflict).toHaveCount(0);
  await expect(viewer.getByRole("tab", { selected: true })).toBeFocused();
});

async function saveGreenProjectFile(page: Page, path: string) {
  await page.goto("/");
  await page.getByRole("radio", { name: "Green" }).check();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const file = await download;
  await file.saveAs(path);
}

// Observe the committed IndexedDB copy independently of the editor's visible settings.
async function storedVersion(page: Page) {
  return page.evaluate(async () => {
    const once = { once: true };
    async function read<T>(request: IDBRequest<T>) {
      const result = Promise.withResolvers<T>();
      request.addEventListener(
        "success",
        () => {
          result.resolve(request.result);
        },
        once,
      );
      request.addEventListener(
        "error",
        () => {
          result.reject(request.error ?? new Error("Cannot read draft"));
        },
        once,
      );
      return result.promise;
    }
    const db = await read(indexedDB.open("lego-art-recovery"));
    try {
      return await read(
        db.transaction("drafts").objectStore("drafts").index("slot").getKey("current"),
      );
    } finally {
      db.close();
    }
  });
}

async function changeAndWaitForCommit(page: Page, name: string) {
  const prior = await storedVersion(page);
  await page.getByRole("radio", { name }).check();
  await expect.poll(async () => storedVersion(page)).not.toBe(prior);
}

test("opening a downloaded project replaces the active recovery copy", async ({
  page,
}, testInfo) => {
  const path = testInfo.outputPath("green.legoart");
  await saveGreenProjectFile(page, path);
  await changeAndWaitForCommit(page, "White");
  const prior = await storedVersion(page);
  await page.getByLabel("Project file", { exact: true }).setInputFiles(path);
  await page.getByRole("button", { name: "Discard and open" }).click();
  await expect(page.getByRole("radio", { name: "Green" })).toBeChecked();
  await expect.poll(async () => storedVersion(page)).not.toBe(prior);
  await checkRestoredGreen(page);
});

async function checkRestoredGreen(page: Page) {
  const restored = await restoreAfterClose(page);
  await expect(restored.getByRole("radio", { name: "Green" })).toBeChecked();
}

test("mobile offers a previous project in the workspace and keeps recovery preferences in Advanced settings", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await expect(page.getByText(turnOff, { exact: true })).toBeAttached();
  await expect(page.getByRole("region", { name: "Local project recovery" })).toHaveCount(0);
  await toggleMobileRecovery(page);
  await checkEmptyReenable(page);
  await checkMobileOffer(page);
});

async function toggleMobileRecovery(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await openAdvanced(page);
  await page.getByRole("button", { name: turnOff }).click();
  await page.getByRole("button", { name: turnOn }).click();
  await expect(page.getByRole("button", { name: turnOff })).toBeVisible();
}

async function checkEmptyReenable(page: Page) {
  await page.reload();
  await expect(page.getByText(turnOff, { exact: true })).toBeAttached();
  await expect(page.getByRole("button", { name: "Restore previous project" })).toHaveCount(0);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("radio", { name: "Green" }).check();
}

async function checkMobileOffer(page: Page) {
  await page.getByRole("button", { name: "Close Settings" }).click();
  await expect(page.getByRole("region", { name: "Local project recovery" })).toHaveCount(0);
  await page.reload();
  const offer = page.getByRole("region", { name: "Local project recovery" });
  await expect(
    page.getByRole("main").getByRole("button", { name: "Restore previous project" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Settings" })
      .getByRole("button", { name: "Restore previous project" }),
  ).toBeVisible();
  await offer.getByRole("button", { name: "Keep current project" }).click();
  await verifyMobileDismissal(page);
}

async function verifyMobileDismissal(page: Page) {
  await expect(page.getByRole("region", { name: "Local project recovery" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open", exact: true })).toBeFocused();
  await page.reload();
  await expect(page.getByText(turnOff, { exact: true })).toBeAttached();
  await expect(page.getByRole("region", { name: "Local project recovery" })).toHaveCount(0);
}

test("a recovery storage failure offers a retry without a restore prompt", async ({ page }) => {
  await page.addInitScript(() => {
    indexedDB.open = () => {
      Reflect.deleteProperty(indexedDB, "open");
      throw new DOMException("Storage unavailable", "InvalidStateError");
    };
  });
  await page.goto("/");
  const notice = page.getByRole("region", { name: "Local project recovery" });
  await expect(notice).toContainText(
    "Local recovery is unavailable. Use Save to keep a project file.",
  );
  await expect(notice.getByRole("button", { name: "Restore previous project" })).toHaveCount(0);
  await notice.getByRole("button", { name: "Retry local recovery" }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
});

test("canceling a restore after mobile edits returns focus to the workspace prompt", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText(turnOff, { exact: true })).toBeAttached();
  await changeAndWaitForCommit(page, "Green");
  await page.setViewportSize({ width: 360, height: 740 });
  await page.reload();
  await editInMobileDrawer(page);
  const restore = page.getByRole("button", { name: "Restore previous project" });
  await restore.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await expect(restore).toBeFocused();
});
async function editInMobileDrawer(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("radio", { name: "48 × 48" }).check();
  await page.getByRole("button", { name: "Close Settings" }).click();
}
