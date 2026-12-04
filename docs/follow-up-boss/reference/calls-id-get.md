Source: https://docs.followupboss.com/reference/calls-id-get

---
updatedAt: 2026-11-10T14:09:18.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /calls/:id

Retrieve a call by id.

> 🚧 Restricted Results
>
> Some call data is not accessible via API and is only visible within the Follow Up Boss application.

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
    "/calls/{id}": {
      "get": {
        "summary": "/calls/:id",
        "description": "Retrieve a call by id.",
        "operationId": "calls-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of a call.",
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
                    "value": "{\n  \"id\": 18,\n  \"created\": \"2014-06-20T23:28:51Z\",\n  \"updated\": \"2014-08-12T17:24:22Z\",\n  \"createdById\": 4,\n  \"updatedById\": 4,\n  \"phone\": \"555-405-0815\",\n  \"personId\": 12254,\n  \"userId\": 4,\n  \"userName\": \"Agent White\",\n  \"note\": \"A note about the call\",\n  \"outcome\": \"Left Message\",\n  \"isIncoming\": false,\n  \"duration\": 63,\n  \"ringDuration\": 5,\n  \"recordingUrl\": \"Content is hidden for privacy reasons.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 18,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2014-06-20T23:28:51Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2014-08-12T17:24:22Z"
                    },
                    "createdById": {
                      "type": "integer",
                      "example": 4,
                      "default": 0
                    },
                    "updatedById": {
                      "type": "integer",
                      "example": 4,
                      "default": 0
                    },
                    "phone": {
                      "type": "string",
                      "example": "555-405-0815"
                    },
                    "personId": {
                      "type": "integer",
                      "example": 12254,
                      "default": 0
                    },
                    "userId": {
                      "type": "integer",
                      "example": 4,
                      "default": 0
                    },
                    "userName": {
                      "type": "string",
                      "example": "Agent White"
                    },
                    "note": {
                      "type": "string",
                      "example": "A note about the call"
                    },
                    "outcome": {
                      "type": "string",
                      "example": "Left Message"
                    },
                    "isIncoming": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    },
                    "duration": {
                      "type": "integer",
                      "example": 63,
                      "default": 0
                    },
                    "ringDuration": {
                      "type": "integer",
                      "example": 5,
                      "default": 0
                    },
                    "recordingUrl": {
                      "type": "string",
                      "example": "Content is hidden for privacy reasons."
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
