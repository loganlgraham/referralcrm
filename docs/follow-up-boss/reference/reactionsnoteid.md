Source: https://docs.followupboss.com/reference/reactionsnoteid

---
updatedAt: 2026-11-10T14:10:18.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /reactions/:id

Fetch a reaction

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
    "/reactions/{id}": {
      "get": {
        "summary": "/reactions/:id",
        "description": "Fetch a reaction",
        "operationId": "reactionsnoteid",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the reaction.",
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
                    "value": "{\n    \"id\": 1363,\n    \"created\": \"2024-03-21T21:14:13Z\",\n    \"createdBy\": \"Tom Minch\",\n    \"createdById\": 1,\n    \"refType\": \"Note\",\n    \"refId\": 2144705,\n    \"body\": \"🤯\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 1363,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2024-03-21T21:14:13Z"
                    },
                    "createdBy": {
                      "type": "string",
                      "example": "Tom Minch"
                    },
                    "createdById": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "refType": {
                      "type": "string",
                      "example": "Note"
                    },
                    "refId": {
                      "type": "integer",
                      "example": 2144705,
                      "default": 0
                    },
                    "body": {
                      "type": "string",
                      "example": "🤯"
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
