Source: https://docs.followupboss.com/reference/actionplanspeople-get

---
updatedAt: 2026-11-10T14:09:26.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /actionPlansPeople

List Action Plans applied to a particular person or list people on a particular Action Plan.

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
    "/actionPlansPeople": {
      "get": {
        "summary": "/actionPlansPeople",
        "description": "List Action Plans applied to a particular person or list people on a particular Action Plan.",
        "operationId": "actionplanspeople-get",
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
            "name": "personId",
            "in": "query",
            "description": "List Action Plans applied to a specified person.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "actionPlanId",
            "in": "query",
            "description": "List People on the specified Action Plan.",
            "schema": {
              "type": "integer",
              "format": "int32"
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"actionPlansPeople\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 2\n  },\n  \"actionPlansPeople\": [\n    {\n      \"id\": 2,\n      \"created\": \"2014-08-19T18:31:43Z\",\n      \"updated\": \"2014-08-19T18:31:43Z\",\n      \"personId\": 10810,\n      \"actionPlanId\": 2,\n      \"status\": \"Running\"\n    },\n    ...\n  ]\n}\n  "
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
