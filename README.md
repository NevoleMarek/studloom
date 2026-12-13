# Studloom

Turn a photo into a mosaic you can build with LEGO pieces. Choose the pieces and baseplates, inspect each placement, then download a step-by-step PDF and a BrickLink wanted list.

![A photo-style kingfisher image beside top and isometric views of its 48 × 48-stud mosaic](docs/media/hero.webp)

[Watch the demo](docs/media/demo.mp4) · [See the gallery](docs/media/gallery.webp) · [Open the Kingfisher build guide (PDF)](docs/media/example-guide.pdf)

Studloom is an independent fan project. LEGO is a trademark of the LEGO Group, which does not sponsor or endorse this project. Clone it to make your own builds, or explore how the [mosaic generator](apps/api/src/domains/generation) fits real pieces to a photo.

## Start on your computer

Install Git and start Docker with Compose. In a terminal, clone the source and build the app on your computer.

```sh
git clone https://github.com/NevoleMarek/studloom.git
cd studloom
docker compose up --build
```

The first build downloads dependencies. When the app starts, open [http://localhost:3000](http://localhost:3000) and choose **Try example**. The bundled demo catalog is ready to use. For more colors, shapes and verified printed pieces, [use a full catalog](#use-a-full-catalog-with-docker). Prefer Bun? Follow the [native setup](CONTRIBUTING.md#run-the-development-app).

## Make your first mosaic

On an empty **Image** tab, choose **Try example** or a subject in the **Example gallery**. The app generates a mosaic with the sample image, parts and layout already selected.

For your own photo, start with these settings.

1. Under **Image**, select **Choose image** (**Replace image** if a photo or example is open), or drop a JPEG, PNG or WebP. Start with one 32 × 32 baseplate and drag the crop over the part of the photo you want to build.
2. Open **Collections** and select **Browse**. Under **Starter presets**, choose **1×1 tiles**, then close Collections. Generation starts when the image and pieces are ready.
3. Open **Mosaic** and select a piece to inspect it. Use **Buying List** for quantities by part and color. Count the baseplates separately.
4. Choose **Save** to download a `.legoart` project you can reopen with **Open**. Download the PDF for assembly or export BrickLink XML for shopping. Check any omitted items before using a partial wanted list.

Save your project before stopping the app. Press Ctrl+C in the terminal to stop it. To start it again, run `docker compose up` in the `studloom` folder.

## Use a full catalog with Docker

Use an existing Studloom catalog SQLite snapshot, or build one with the [full catalog installer](apps/api/README.md#install-the-full-catalog). For the installer, install the [pinned Bun version](CONTRIBUTING.md#run-the-development-app) and run `bun run setup` in the project folder. Then open the installer with an internet connection and keep using Docker to run the app. In the project folder, create or edit `.env` and set `LEGO_ART_CATALOG_DB` to the absolute path of the catalog’s SQLite file. Save your open project and stop the app, then start with the read-only catalog mount.

```sh
docker compose -f compose.yaml -f compose.catalog.yaml up --build
```

## Help and feedback

If the generator cannot cover the board, include a 1×1 piece in the required family or loosen the repetition cap. If an upload fails, check that the photo fits the 25 MiB and 16 megapixel limits.

[Report a bug or suggest an improvement](https://github.com/NevoleMarek/studloom/issues/new/choose). For security issues, use [private reporting](SECURITY.md). See [how photos and projects are stored](docs/PRIVACY.md) or [how to contribute](CONTRIBUTING.md).

## License

The project’s original software is licensed under the [BSD Zero Clause License (0BSD)](LICENSE). Third-party software, fonts, artwork and catalog data retain their own terms. See the [third-party notices](THIRD_PARTY_NOTICES.md).
