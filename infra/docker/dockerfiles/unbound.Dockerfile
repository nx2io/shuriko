# SPDX-License-Identifier: AGPL-3.0-only
# Maintained Alpine distro package for Unbound (replaces unmaintained mvance/unbound:1.22.0).
FROM alpine:3.21
RUN apk add --no-cache unbound \
    && mkdir -p /etc/unbound /run/unbound \
    && chown -R unbound:unbound /etc/unbound /run/unbound
USER unbound
EXPOSE 53/udp 53/tcp
ENTRYPOINT ["unbound", "-d", "-c", "/etc/unbound/unbound.conf"]
