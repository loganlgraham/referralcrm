Source: https://docs.followupboss.com/reference/emevents-get

---
updatedAt: 2026-11-10T14:09:38.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /emEvents

List email marketing events.

This endpoint returns information on marketing emails sent out and related statistics on opens, clicks, bounces, unsubscribes and spam reports. It also includes information about email blasts and automated drip emails.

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
    "/emEvents": {
      "get": {
        "summary": "/emEvents",
        "description": "List email marketing events.",
        "operationId": "emevents-get",
        "parameters": [
          {
            "name": "type",
            "in": "query",
            "description": "Find email marketing events based on type. Options include `delivered`, `open`, `click`, `bounced`, `soft-bounce`, `hard-bounce`, `unsubscribe`, `spamreport` and `dropped`.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "personId",
            "in": "query",
            "description": "Find email marketing events by person ID.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "updatedAfter",
            "in": "query",
            "description": "Find email marketing events that have been created or updated after the specified time.",
            "schema": {
              "type": "string",
              "format": "date-time"
            }
          },
          {
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. Max 100.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 10
            }
          },
          {
            "name": "offset",
            "in": "query",
            "description": "Specifies the number of rows to skip before starting to return results.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 0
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"emEvents\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 102938\n  },\n  \"emEvents\": [\n    {\n      \"count\": 2,\n      \"type\": \"open\",\n      \"personId\": 10911,\n      \"campaignId\": 102,\n      \"campaignName\": \"Can I help\",\n      \"created\": \"2017-01-03T19:20:49Z\",\n      \"updated\": \"2017-01-03T19:20:49Z\"\n    },\n    ...\n  ]\n}"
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
