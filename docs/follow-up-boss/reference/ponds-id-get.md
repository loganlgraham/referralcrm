Source: https://docs.followupboss.com/reference/ponds-id-get

---
updatedAt: 2026-11-10T14:10:11.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /ponds/:id

Get a pond by id.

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
      "get": {
        "summary": "/ponds/:id",
        "description": "Get a pond by id.",
        "operationId": "ponds-id-get",
        "parameters": [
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
                    "value": " {\n      \"id\": 23,\n      \"name\": \"Palm Beach Pond\",\n      \"userId\": 14,\n      \"userIds\": [ 14, 23, 24 ]\n }"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 23,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Palm Beach Pond"
                    },
                    "userId": {
                      "type": "integer",
                      "example": 14,
                      "default": 0
                    },
                    "userIds": {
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
