Source: https://docs.followupboss.com/reference/actionplanspeople-id-put

---
updatedAt: 2026-11-10T14:09:27.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /actionPlansPeople/:id

Update the status of an Action Plan to Person relationship.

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
    "/actionPlansPeople/{id}": {
      "put": {
        "summary": "/actionPlansPeople/:id",
        "description": "Update the status of an Action Plan to Person relationship.",
        "operationId": "actionplanspeople-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the Action Plan People object.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          }
        ],
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "status"
                ],
                "properties": {
                  "status": {
                    "type": "string",
                    "description": "The desired state of the applied action plan. Either `Running` or `Paused`."
                  }
                }
              }
            }
          }
        },
        "responses": {
          "200": {
            "description": "200",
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
