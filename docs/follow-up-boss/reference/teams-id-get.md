Source: https://docs.followupboss.com/reference/teams-id-get

---
updatedAt: 2026-11-10T14:10:08.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /teams/:id

Get a team by id.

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
    "/teams/{id}": {
      "get": {
        "summary": "/teams/:id",
        "description": "Get a team by id.",
        "operationId": "teams-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The team id.",
            "schema": {
              "type": "string"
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
                    "value": " {\n      \"id\": 8,\n      \"name\": \"Palm Beach Team\",\n      \"userIds\": [ 12, 14, 23 ],\n      \"leaderIds\": [ 14 ]\n }"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 8,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Palm Beach Team"
                    },
                    "userIds": {
                      "type": "array",
                      "items": {
                        "type": "integer",
                        "example": 12,
                        "default": 0
                      }
                    },
                    "leaderIds": {
                      "type": "array",
                      "items": {
                        "type": "integer",
                        "example": 14,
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
