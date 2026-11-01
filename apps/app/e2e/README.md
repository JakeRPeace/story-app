# End-to-end tests

The Playwright web servers and mock backend use configurable local ports. Set any of these environment variables when running the build or suite from `apps/app`:

| Variable | Default | Used for |
| --- | ---: | --- |
| `E2E_LOCAL_PORT` | `4391` | Local web build |
| `E2E_HOSTED_ON_PORT` | `4392` | Hosted build with Readers enabled |
| `E2E_HOSTED_OFF_PORT` | `4393` | Hosted build with Readers disabled |
| `E2E_MOCK_PORT` | `4394` | Synthetic Supabase mock backend |

Each value must be an integer from `1024` through `65535`. Unset or empty variables use their defaults. The mock port is also embedded in web exports, so rebuild with `pnpm e2e:build` after changing `E2E_MOCK_PORT`, then run `pnpm test:e2e`.
