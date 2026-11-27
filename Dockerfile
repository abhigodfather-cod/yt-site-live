FROM debian:trixie-slim

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium \
      xvfb \
      x11-utils \
      ffmpeg \
      fonts-deva fonts-noto-color-emoji fonts-liberation ca-certificates \
      tini \
    && rm -rf /var/lib/apt/lists/*

COPY stream.sh /usr/local/bin/stream.sh
RUN chmod +x /usr/local/bin/stream.sh

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/stream.sh"]
