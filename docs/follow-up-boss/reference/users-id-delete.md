Source: https://docs.followupboss.com/reference/users-id-delete

---
updatedAt: 2026-11-10T14:09:22.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /users/:id

Delete a user.

[block:callout]
{
  "type": "warning",
  "title": "Delete Access",
  "body": "This method can only be accessed by administrators."
}
[/block]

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
    "/users/{id}": {
      "delete": {
        "summary": "/users/:id",
        "description": "Delete a user.",
        "operationId": "users-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "ID of user to delete.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          },
          {
            "name": "assignTo",
            "in": "query",
            "description": "ID of another user to reassign the deleted user's leads to.",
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
