Source: https://docs.followupboss.com/reference/webhooks-id-get

---
updatedAt: 2026-11-10T14:09:54.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /webhooks/:id

Get details of a specific webhook.

> 🚧 Restricted Access
>
> Retrieving webhooks is restricted to the account owner and the associated registered system.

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
    "/webhooks/{id}": {
      "get": {
        "summary": "/webhooks/:id",
        "description": "Get details of a specific webhook.",
        "operationId": "webhooks-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the webhook.",
            "required": true,
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "X-System",
            "in": "header",
            "description": "The name of the registered system.",
            "required": true,
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "X-System-Key",
            "in": "header",
            "description": "The key of the registered system.",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n\t\"id\": 1004,\n  \"status\": \"Active\",\n  \"event\": \"peopleCreated\",\n  \"url\": \"https://acmeLeadProvider.com/callbacks/followupboss/peopleCreated\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 1004,
                      "default": 0
                    },
                    "status": {
                      "type": "string",
                      "example": "Active"
                    },
                    "event": {
                      "type": "string",
                      "example": "peopleCreated"
                    },
                    "url": {
                      "type": "string",
                      "example": "https://acmeLeadProvider.com/callbacks/followupboss/peopleCreated"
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
