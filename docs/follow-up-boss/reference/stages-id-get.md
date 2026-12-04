Source: https://docs.followupboss.com/reference/stages-id-get

---
updatedAt: 2026-11-10T14:09:43.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /stages/:id

Get a stage by id.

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
      "get": {
        "summary": "/stages/:id",
        "description": "Get a stage by id.",
        "operationId": "stages-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the stage to retrieve.",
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
                    "value": "{\n  \"id\": 7,\n  \"name\": \"Pending\",\n  \"orderWeight\": 7000,\n  \"isProtected\": false,\n  \"peopleCount\": 10\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 7,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Pending"
                    },
                    "orderWeight": {
                      "type": "integer",
                      "example": 7000,
                      "default": 0
                    },
                    "isProtected": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    },
                    "peopleCount": {
                      "type": "integer",
                      "example": 10,
                      "default": 0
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
