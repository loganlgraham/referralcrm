Source: https://docs.followupboss.com/reference/reactions-reftype-refid-delete

---
updatedAt: 2026-11-10T14:10:19.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /reactions/:refType/:refId

Delete a reaction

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
      "delete": {
        "summary": "/reactions/:refType/:refId",
        "description": "Delete a reaction",
        "operationId": "reactions-reftype-refid-delete",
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
              "type": "string"
            },
            "required": true
          },
          {
            "name": "emoji",
            "in": "query",
            "description": "Single character emoji reaction to delete",
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "204": {
            "description": "204",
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
        },
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {},
              "examples": {
                "Request Example": {
                  "value": {
                    "body": "👏"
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
