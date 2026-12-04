Source: https://docs.followupboss.com/reference/tasks-id-delete

---
updatedAt: 2026-11-10T14:09:46.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /tasks/:id

Delete a task.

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
    "/tasks/{id}": {
      "delete": {
        "summary": "/tasks/:id",
        "description": "Delete a task.",
        "operationId": "tasks-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the task to delete.",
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
