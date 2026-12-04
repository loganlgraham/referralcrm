Source: https://docs.followupboss.com/reference/actionplans-get

---
updatedAt: 2026-11-10T14:09:26.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /actionPlans

Get a list of Action Plans.

> 🚧 Deprecation Notice: Upcoming Automations 2.0 Changes
>
> This endpoint is planned for deprecation as part of the Automations 2.0 rollout. While no date has been set, we will provide a clear migration path shortly to ensure a smooth transition.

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
    "/actionPlans": {
      "get": {
        "summary": "/actionPlans",
        "description": "Get a list of Action Plans.",
        "operationId": "actionplans-get",
        "parameters": [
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
          },
          {
            "name": "sort",
            "in": "query",
            "description": "Sort Action Plans by a given field. (e.g., \"id\" or \"name\")",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "status",
            "in": "query",
            "description": "Search for Action Plans with one of the following statuses: `Active`,`Deleted`, or `Active,Deleted` (if you want both).",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "names",
            "in": "query",
            "description": "Search for Action Plans by `name`. Use array parameters format with encoded values, e.g. `/actionPlans?names[]=Action%20Plan%20Name%201&names[]=Action%20Plan%20Name%202`.",
            "schema": {
              "type": "array",
              "items": {
                "type": "string"
              }
            }
          },
          {
            "name": "ids",
            "in": "query",
            "description": "Search for Action Plans by `id`. Use a comma separated list, e.g. `/actionPlans?ids=287564,67484,8436437`",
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"actionPlans\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 6\n  },\n  \"actionPlans\": [\n    {\n      \"id\": 6,\n      \"created\": \"2014-08-24T22:12:53Z\",\n      \"updated\": \"2014-08-24T22:12:53Z\",\n      \"name\": \"Qualify buyer leads\",\n      \"status\": \"Active\"\n    },\n    ...\n  ]\n}"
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
