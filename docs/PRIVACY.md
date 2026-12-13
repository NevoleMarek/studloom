# Photos and project files

When you run Studloom from a clone using the [local setup](../README.md#start-on-your-computer), your browser sends the **original photo**, including the area outside your crop, to the generator on your computer.

The generator discards the photo after processing. The server keeps recent generated layouts and selections in memory. Restarting the process clears them. Request logs include the endpoint path, request ID, status, timing and operation details. These logs are local to your installation. See the [API retention limits](../apps/api/README.md#placements-and-retention).

## What stays on your device

Local recovery is on by default. It keeps one copy of your project and source photo in this browser’s IndexedDB. When a previous copy is available, a prompt above the workspace tabs offers **Restore previous project** or **Keep current project**. Automatic saving pauses until you choose. To delete the copy and stop automatic saves, open **Advanced settings** and choose **Turn off recovery and delete copy**. On a small screen, open **Settings** first. Choose **Turn on local recovery** there to enable it again. Clearing site data removes both the copy and your recovery preference, so recovery starts enabled on your next visit. A different browser or site address has its own storage.

**Save** downloads a `.legoart` file with your settings, selections, available generated layout and any source photo. A shared file can reveal the original, uncropped photo and its metadata. For a public bug report, reproduce the problem with a photo you can share.

The PDF shows the build, parts and any artwork title you enter. The BrickLink wanted list contains part and color identifiers and quantities. You decide whether to upload that list to BrickLink.

Delete downloaded projects and exports from your device and backups when you no longer need them.
