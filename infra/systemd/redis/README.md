# API host Redis (`infra/systemd/redis`)

`setup.sh` installs Redis on the Ubuntu 24.04 machine that runs the API and configures it for this control plane.

```sh
sudo ./infra/systemd/redis/setup.sh
```

Optional environment variables:

| Variable           | Default                             | Meaning                                            |
| ------------------ | ----------------------------------- | -------------------------------------------------- |
| `REDIS_BIND`       | source address of the default route | IPv4 address Redis listens on, besides `127.0.0.1` |
| `REDIS_ALLOW_FROM` | any                                 | Source IP or CIDR allowed to connect to port 6379  |
| `REDIS_PASSWORD`   | generated (`openssl rand -hex 32`)  | Alphanumeric password used on the first run        |
| `REDIS_MAXMEMORY`  | `1024mb`                            | Redis `maxmemory`, for example `512mb`             |

The script writes `/etc/redis/shuriko.conf` (mode 640, `root:redis`) and points `redis-server.service` at that file. The password and URL are stored in `/etc/shuriko/redis.env` (mode 600, `root:root`). A later run reuses that password. To rotate it, stop the API, delete `/etc/shuriko/redis.env`, rerun the script, and update the API.

Set the printed URL on the API:

```sh
REDIS_URL=redis://:<password>@<server-ip>:6379
```

A client on the Redis host can keep using `127.0.0.1`. The same password is required there.

## What it configures

- The server's IPv4 address and `127.0.0.1`, `protected-mode yes`, and `requirepass`. The address comes from the default route unless `REDIS_BIND` is set.
- TCP 6379 to that address. `ufw` gets an allow rule (from `REDIS_ALLOW_FROM` when that is set). If firewalld is already running, the rule is added there instead. nftables input chains whose policy is drop or reject get an accept for the same address. The script does not enable ufw, so an inactive firewall stays inactive and SSH stays as it was. A cloud firewall in front of the host is separate and still has to allow the port.
- Memory only (`save ""`, `appendonly no`), with `/run/redis` (tmpfs) as the working directory. A restart starts with an empty store: users sign in again, monthly token budget counters and spent-token records reset, and exit nodes reappear at their next heartbeat. Files from an earlier setup in `/var/lib/redis` are no longer used. The script lists them but does not delete them.
- `maxmemory` uses `noeviction` so spent-token tombstones are never silently evicted before expiry; if Redis reaches memory limit, `/v1/internal/tokens/redeem` fails closed (`503`) rather than permitting double-spends.
- `FLUSHALL`, `FLUSHDB`, `DEBUG`, `CONFIG`, `REPLICAOF`, `SLAVEOF`, `MIGRATE`, and `MODULE` are disabled. `KEYS` stays enabled because the API uses it.
- `vm.overcommit_memory=1`, `net.core.somaxconn=1024`, and transparent hugepages set to `never` before Redis starts.

Compose development Redis is separate: `infra/docker/docker-compose.api.yml` still runs `redis:7-alpine` with no password and no persistence.
