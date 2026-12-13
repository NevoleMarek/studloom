# syntax=docker/dockerfile:1
FROM oven/bun:canary-slim@sha256:520004972303b84fe1aa794bd17472b4b1c586bf584eb1dff16a10bd1b8bc68f AS bun
FROM ubuntu:24.04 AS renderer

COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl imagemagick leocad unzip xauth xvfb \
  && rm -rf /var/lib/apt/lists/*

ENV LDRAWDIR=/ldraw \
    PIPELINE_MODE=full \
    PIPELINE_OUTPUT_DIR=/out \
    PIPELINE_DATA_DIR=/data \
    PIPELINE_REVISION=auto

WORKDIR /pipeline
RUN convert -size 48x48 xc:#444444 /pipeline/placeholder.png
COPY package.json ./
RUN bun install --production
COPY data/ldraw_palette.json ./data/
COPY *.ts docker-entrypoint.sh ./
RUN chmod +x /pipeline/docker-entrypoint.sh
ENTRYPOINT ["/pipeline/docker-entrypoint.sh"]
CMD []

FROM renderer
RUN cd /tmp \
  && curl -fsSL -o complete.zip https://library.ldraw.org/library/updates/complete.zip \
  && unzip -q complete.zip -d /tmp \
  && mv /tmp/ldraw /ldraw \
  && rm -f complete.zip
