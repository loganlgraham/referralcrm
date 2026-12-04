Source: https://docs.followupboss.com/reference/notes-id-delete

---
updatedAt: 2026-11-10T14:09:17.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /notes/:id

Delete a note.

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
    "/notes/{id}": {
      "delete": {
        "summary": "/notes/:id",
        "description": "Delete a note.",
        "operationId": "notes-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the note to delete.",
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
