Source: https://docs.followupboss.com/reference/threadedreplies-copy

---
updatedAt: 2026-11-10T14:10:21.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /threadedReplies/:id

Fetches a threaded reply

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
    "/threadedReplies/{id}": {
      "get": {
        "summary": "/threadedReplies/:id",
        "description": "Fetches a threaded reply",
        "operationId": "threadedreplies-copy",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the reply to return.",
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
                    "value": "{\n    \"id\": 1,\n    \"created\": \"2024-01-11T18:50:12Z\",\n    \"updated\": \"2024-01-26T19:13:27Z\",\n    \"createdById\": 1,\n    \"refType\": \"Note\",\n    \"refId\": 468,\n    \"body\": \"Hello world part 2\",\n    \"reactions\": {\n   \t\t\"id\": 1363,\n      \"created\": \"2024-03-21T21:14:13Z\",\n      \"createdBy\": \"Tom Minch\",\n      \"createdById\": 1,\n      \"refType\": \"Note\",\n      \"refId\": 2144705,\n      \"body\": \"🤯\"\n   \t}\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2024-01-11T18:50:12Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2024-01-26T19:13:27Z"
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
                      "example": 468,
                      "default": 0
                    },
                    "body": {
                      "type": "string",
                      "example": "Hello world part 2"
                    },
                    "reactions": {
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
