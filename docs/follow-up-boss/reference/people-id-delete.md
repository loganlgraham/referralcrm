Source: https://docs.followupboss.com/reference/people-id-delete

---
updatedAt: 2026-11-10T14:09:07.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /people/:id

Delete a person by id.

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
    "/people/{id}": {
      "delete": {
        "summary": "/people/:id",
        "description": "Delete a person by id.",
        "operationId": "people-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "ID of person.",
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
