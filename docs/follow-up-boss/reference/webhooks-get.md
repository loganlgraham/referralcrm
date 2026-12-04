Source: https://docs.followupboss.com/reference/webhooks-get

---
updatedAt: 2026-11-10T14:09:53.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /webhooks

Get a list of webhooks.

> 📘 Detailed Webhook Guide
>
> For more details and information about webhooks, see the full guide [here](webhooks-guide).

> 🚧 Restricted Access
>
> Retrieving webhooks is restricted to the account owner and the associated registered system.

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
    "/webhooks": {
      "get": {
        "summary": "/webhooks",
        "description": "Get a list of webhooks.",
        "operationId": "webhooks-get",
        "parameters": [
          {
            "name": "sort",
            "in": "query",
            "description": "The sort order. Can be one of the following: `id`, `created`, `updated`, `status` or `event`.",
            "schema": {
              "type": "string",
              "default": "created"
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
            "name": "event",
            "in": "query",
            "description": "Search for webhooks by event. (e.g., `peopleCreated` or `peopleUpdated`)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "status",
            "in": "query",
            "description": "Search for webhooks by status. Status can be `Active` or `Disabled`.",
            "schema": {
              "type": "string",
              "enum": [
                "Active",
                "Disabled"
              ]
            }
          },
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"webhooks\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 3\n  },\n  \"webhooks\": [\n    {\n      \"id\": 1001,\n      \"event\": \"peopleCreated\",\n      \"status\": \"Active\",\n      \"url\": \"https://acmeLeadProvider.com/callbacks/peopleCreated\"\n    },\n    {\n      \"id\": 1002,\n      \"event\": \"peopleUpdated\",\n      \"status\": \"Active\",\n      \"url\": \"https://acmeLeadProvider.com/callbacks/peopleUpdated\"\n    },\n    {\n      \"id\": 1003,\n      \"event\": \"peopleDeleted\",\n      \"status\": \"Active\",\n      \"url\": \"https://acmeLeadProvider.com/callbacks/peopleDeleted\"\n    },\n  ]\n}"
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
