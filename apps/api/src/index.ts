import { getConfig } from "@api/app/config";
import { stdoutSink } from "@api/app/request-event";
import { withWeb } from "@api/app/web";
import { getCatalogRevision } from "@api/domains/catalog/repository";
import { createApp } from "@api/main";

const config = getConfig();
const catalogRevision = getCatalogRevision();
const api = createApp({
  version: config.APP_VERSION,
  assetBaseUrl: config.LEGO_ART_PUBLIC_ASSET_BASE_URL,
});
stdoutSink({
  level: "info",
  event: "startup",
  version: config.APP_VERSION,
  port: config.PORT,
  catalogRevision,
});

const server = {
  hostname: config.API_HOST,
  port: config.PORT,
  fetch: withWeb(api, config.WEB_DIST).fetch,
};
export default server;
