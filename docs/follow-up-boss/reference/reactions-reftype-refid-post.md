Source: https://docs.followupboss.com/reference/reactions-reftype-refid-post

---
updatedAt: 2026-11-10T14:10:18.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /reactions/:refType/:refId

Add a reaction to a corresponding reference data object, e.g. "Note" or "ThreadedReply"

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
    "/reactions/{refType}/{refId}": {
      "post": {
        "summary": "/reactions/:refType/:refId",
        "description": "Add a reaction to a corresponding reference data object, e.g. \"Note\" or \"ThreadedReply\"",
        "operationId": "reactions-reftype-refid-post",
        "parameters": [
          {
            "name": "refType",
            "in": "path",
            "description": "The type of entity that is being reacted to.",
            "schema": {
              "type": "string",
              "enum": [
                "Note",
                "Call",
                "ThreadedReply"
              ]
            },
            "required": true
          },
          {
            "name": "refId",
            "in": "path",
            "description": "The ID of the type of item that is being reacted to.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          }
        ],
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "body": {
                    "type": "string",
                    "description": "The single-character emoji reaction."
                  }
                }
              },
              "examples": {
                "Request Example": {
                  "value": {
                    "body": "🤣"
                  }
                }
              }
            }
          }
        },
        "responses": {
          "201": {
            "description": "201",
            "content": {
              "text/plain": {
                "examples": {
                  "Result": {
                    "value": "[]"
                  }
                },
                "schema": {
                  "type": "array",
                  "items": {
                    "type": "object",
                    "properties": {}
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
