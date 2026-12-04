Source: https://docs.followupboss.com/reference/ponds-id-delete

---
updatedAt: 2026-11-10T14:10:12.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /ponds/:id

Delete a pond by id.

> 📘 Reassigning Agents
>
> When deleting a Pond, Follow Up Boss will re-assign any contacts still in the pond to the agent you specify with the `assignTo` parameter.  The `assignTo` parameter is required.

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
    "/ponds/{id}": {
      "delete": {
        "summary": "/ponds/:id",
        "description": "Delete a pond by id.",
        "operationId": "ponds-id-delete",
        "parameters": [
          {
            "name": "assignTo",
            "in": "query",
            "description": "Select which agent should receive any contacts currently in this pond after it is deleted.",
            "required": true,
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "id",
            "in": "path",
            "description": "The pond id.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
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
