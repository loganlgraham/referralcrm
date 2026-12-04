Source: https://docs.followupboss.com/reference/emcampaigns-get

---
updatedAt: 2026-11-10T14:09:38.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /emCampaigns

List email marketing campaigns.

> 🚧 Large campaigns may return 500 errors at high page sizes
>
> This endpoint returns the full HTML body (`bodyHtml`) of every campaign by default, so accounts with large, data-heavy campaigns can produce a response big enough to exhaust the server's memory limit. This surfaces as an empty `500` response with `x-cache: Error from cloudfront` (it is not a CloudFront or malformed-request issue). If you hit this, reduce the `limit` parameter — start at `limit=10` and raise it gradually. Heavy campaigns may still error at `limit=50` or above.

> 📘 Origin Details
>
> The `origin` field specifies which email marketing tool was used for a particular email campaign. The `originId` field will have an ID associated with the specified email marketing tool.

Campaigns are marketing emails that are sent out to people in Follow Up Boss. These could be one-off email blasts or automated drip emails.

As Follow Up Boss has built-in email marketing functionality and also integrates with third-party email marketing tools, this API will return information about both.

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
    "/emCampaigns": {
      "get": {
        "summary": "/emCampaigns",
        "description": "List email marketing campaigns.",
        "operationId": "emcampaigns-get",
        "parameters": [
          {
            "name": "origin",
            "in": "query",
            "description": "Search for campaigns from a specific origin.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "originId",
            "in": "query",
            "description": "Search for campaigns with a specific ID from the originating system.",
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"emCampaigns\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 97\n  },\n  \"emCampaigns\": [\n    {\n      \"id\": 102,\n      \"origin\": \"Curaytor\",\n      \"originId\": \"912\",\n      \"name\": \"Can I help\",\n      \"subject\": \"Can I help?\",\n      \"bodyHtml\": \"I saw you're browsing our website, can I help with...\"\n    },\n    ...\n  ]\n}"
                  }
                }
              }
            }
          },
          "400": {
            "description": "400",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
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
