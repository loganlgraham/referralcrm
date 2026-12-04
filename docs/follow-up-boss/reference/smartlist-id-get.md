Source: https://docs.followupboss.com/reference/smartlist-id-get

---
updatedAt: 2026-11-10T14:09:23.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /smartLists/:id

Retrieve a Smart List by id.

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
    "/smartLists/{id}": {
      "get": {
        "summary": "/smartLists/:id",
        "description": "Retrieve a Smart List by id.",
        "operationId": "smartlist-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the Smart List.",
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
                    "value": "{\n  \"id\": 6,\n  \"name\": \"Pending\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 6,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Pending"
                    }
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
