Source: https://docs.followupboss.com/reference/ratelimit-limits-get

---
updatedAt: 2026-11-10T14:10:23.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /rateLimit/limits

Currently-configured rate limits for the calling partner system. Cheaper than /v1/rateLimit/usage (no Redis fan-out).

> 📘 Currently-configured limits
>
> Returns the rate-limit configuration applied to the calling registered system.

> 📘 Use this for cheap polling
>
> If you only need to know your limits — not your usage — call this endpoint. It avoids the Redis aggregation that powers `/v1/rateLimit/usage`.

> 📘 Authentication
>
> Requires valid `X-System` and `X-System-Key` as request headers.

## Response

| Field                                | Type   | Description                                                                                                                             |
| :----------------------------------- | :----- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| `system`                             | string | The calling system's registered name.                                                                                                   |
| `current_limits.across_all_accounts` | object | Per-route global ceilings shared across all accounts using this system. `default` is the catch-all; named keys are per-route overrides. |
| `current_limits.per_account`         | object | Per-account ceilings (each individual account using this system gets this many requests).                                               |

## Example response

```json
{
  "system": "your-system",
  "current_limits": {
    "across_all_accounts": { "default": 750, "GET.people": 100 },
    "per_account": { "default": 25 }
  }
}
```

## Errors

| Status | Meaning                                         |
| :----- | :---------------------------------------------- |
| 401    | Missing or invalid user API key.                |
| 403    | Only registered systems can call this endpoint. |

## Related

* [GET /v1/rateLimit/usage](rate-limit-usage-get) — same `current_limits` plus 24h usage totals.
* [Rate Limiting](rate-limiting) — overview of how rate limiting is enforced.

# OpenAPI definition

```json
{
  "openapi": "3.1.0",
  "info": {
    "title": "api-settings",
    "version": "1.0"
  },
  "servers": [
    {
      "url": "https://api.followupboss.com/v1"
    }
  ],
  "components": {
    "securitySchemes": {
      "sec0": {
        "type": "http",
        "scheme": "basic"
      }
    }
  },
  "security": [
    {
      "sec0": []
    }
  ],
  "paths": {
    "/v1/rateLimit/limits": {
      "get": {
        "summary": "/rateLimit/limits",
        "description": "Currently-configured rate limits for the calling partner system. Cheaper than /v1/rateLimit/usage (no Redis fan-out).",
        "operationId": "ratelimit-limits-get",
        "parameters": [
          {
            "name": "X-System",
            "in": "header",
            "description": "The name of the registered system.",
            "required": true,
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "X-System-Key",
            "in": "header",
            "description": "The key of the registered system.",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"system\": \"your-system\",\n  \"current_limits\": {\n    \"across_all_accounts\": { \"default\": 750, \"GET.people\": 100 },\n    \"per_account\": { \"default\": 25 }\n  }\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "system": {
                      "type": "string",
                      "example": "your-system"
                    },
                    "current_limits": {
                      "type": "object",
                      "properties": {
                        "across_all_accounts": {
                          "type": "object",
                          "properties": {
                            "default": {
                              "type": "integer",
                              "example": 750,
                              "default": 0
                            },
                            "GET.people": {
                              "type": "integer",
                              "example": 100,
                              "default": 0
                            }
                          }
                        },
                        "per_account": {
                          "type": "object",
                          "properties": {
                            "default": {
                              "type": "integer",
                              "example": 25,
                              "default": 0
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          "403": {
            "description": "403",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"error\": \"Only registered systems can use this endpoint.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "error": {
                      "type": "string",
                      "example": "Only registered systems can use this endpoint."
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  "x-readme": {
    "headers": [],
    "explorer-enabled": true,
    "proxy-enabled": true
  },
  "x-readme-fauxas": true
}
```
