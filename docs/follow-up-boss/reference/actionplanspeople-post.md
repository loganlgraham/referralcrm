Source: https://docs.followupboss.com/reference/actionplanspeople-post

---
updatedAt: 2026-11-10T14:09:26.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /actionPlansPeople

Apply an Action Plan to a person.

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
      "post": {
        "summary": "/actionPlansPeople",
        "description": "Apply an Action Plan to a person.",
        "operationId": "actionplanspeople-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "personId",
                  "actionPlanId"
                ],
                "properties": {
                  "personId": {
                    "type": "integer",
                    "description": "The ID of the person to whom you would like to apply the action plan.",
                    "format": "int32"
                  },
                  "actionPlanId": {
                    "type": "integer",
                    "description": "The ID of the action plan to apply",
                    "format": "int32"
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
