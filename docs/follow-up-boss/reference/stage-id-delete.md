Source: https://docs.followupboss.com/reference/stage-id-delete

---
updatedAt: 2026-11-10T14:09:44.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /stages/:id

Delete a stage.

> ❗️ Protected Stages
>
> If the `isProtected` property of a stage is `true`, you can not delete the stage.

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
    "/stages/{id}": {
      "delete": {
        "summary": "/stages/:id",
        "description": "Delete a stage.",
        "operationId": "stage-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the stage to delete.",
            "required": true,
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "assignStageId",
            "in": "query",
            "description": "The stage id to assign to action plans referencing the deleted stage.",
            "required": true,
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
